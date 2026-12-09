import { test, expect } from '@playwright/test'
import { encodeBlueprint as encode, packVersion as version } from './helpers/encode-blueprint'
import { waitForEditor, loadBlueprint } from './helpers/fbe-test-api'
import { suppressOverlays, CODE_PANEL_SELECTOR } from './helpers/overlays'

/*
    The code drawer (PLAN.md 4.5): a CodeMirror editor in a right-side drawer that
    is data-probe-dom-ui, loaded on first open.

    Four things are pinned here:
    - keys typed into the drawer's editor never reach the editor's keybinds, and
      Escape closes the drawer;
    - the drawer covers only its own width, so a canvas click left of it still
      hits the canvas;
    - the CodeMirror chunk is not requested until the drawer is first opened;
    - the text caret can be seen against the drawer's dark background.
*/

type Rgb = [number, number, number]

/** The red, green and blue of a computed `rgb()` or `rgba()` colour. */
function parseRgb(colour: string): Rgb {
    const parts = /^rgba?\((\d+), (\d+), (\d+)/.exec(colour)
    if (parts === null) throw new Error(`not a computed rgb colour: ${colour}`)
    return [Number(parts[1]), Number(parts[2]), Number(parts[3])]
}

/** The WCAG contrast ratio of two colours, from 1 (the same) to 21 (black on white). */
function contrastRatio(a: Rgb, b: Rgb): number {
    const luminance = (rgb: Rgb): number => {
        const [r, g, b] = rgb.map(channel => {
            const c = channel / 255
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        }) as Rgb
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
    return (lighter + 0.05) / (darker + 0.05)
}

const ONE_CHEST = encode({
    item: 'blueprint',
    version: version(2, 0, 55),
    entities: [
        {
            entity_number: 1,
            name: 'wooden-chest',
            position: { x: 1, y: 1 },
            direction: 0,
        },
    ],
})

const DRAWER = CODE_PANEL_SELECTOR

test.describe('code panel', () => {
    test.beforeEach(async ({ page }) => {
        await suppressOverlays(page)
        await waitForEditor(page)
    })

    test('typing into the drawer leaves the editor alone and Escape closes it', async ({
        page,
    }) => {
        await loadBlueprint(page, ONE_CHEST)
        const before = await page.evaluate(async () => ({
            mode: window.__fbe_test.editorMode(),
            blueprint: await window.__fbe_test.encodeLoaded(),
        }))
        expect(before.blueprint.length).toBeGreaterThan(0)

        await page.evaluate(() => window.__fbe_test.openCodePanel('local x = 1\n'))
        const drawer = page.locator(DRAWER)
        await expect(drawer).toBeVisible()

        await drawer.locator('.cm-content').click()
        // Letters the editor binds (E, Q, R, F, G, X, Z, Y, W, A, S, D, N) plus the
        // info panel key i. None may reach the editor while focus is in the drawer.
        await page.keyboard.type('weasdqrfgxzyni')

        const typed = await drawer.locator('.cm-content').textContent()
        expect(typed).toContain('weasdqrfgxzyni')

        const after = await page.evaluate(async () => ({
            mode: window.__fbe_test.editorMode(),
            blueprint: await window.__fbe_test.encodeLoaded(),
        }))
        expect(after).toEqual(before)
        expect(
            await page.evaluate(
                () => document.getElementById('info-panel')?.classList.contains('active') ?? false
            )
        ).toBe(false)

        await page.keyboard.press('Escape')
        await expect(drawer).toBeHidden()
    })

    test('a canvas click outside the drawer still hits the canvas', async ({ page }) => {
        await page.evaluate(() => window.__fbe_test.openCodePanel('x'))
        const drawer = page.locator(DRAWER)
        await expect(drawer).toBeVisible()

        const box = await drawer.boundingBox()
        if (box === null) throw new Error('code drawer has no bounding box')
        // Left of the drawer, clear of the bottom-left settings pane.
        const point = { x: Math.max(20, box.x - 100), y: 200 }
        expect(point.x).toBeLessThan(box.x)

        const hit = await page.evaluate(
            ({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? '',
            point
        )
        expect(hit).toBe('CANVAS')

        // A point inside the drawer is not the canvas: the drawer does cover itself.
        const inside = await page.evaluate(
            ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-probe-dom-ui]') != null,
            { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        )
        expect(inside).toBe(true)
    })

    test('the CodeMirror chunk is requested only on first open', async ({ page }) => {
        const requested: string[] = []
        page.on('request', request => {
            if (/codePanelEditor|codemirror|@codemirror/i.test(request.url())) {
                requested.push(request.url())
            }
        })

        // Give the page time to finish starting up before the baseline is taken.
        await page.waitForLoadState('networkidle')
        expect(requested).toEqual([])

        const opened = page.waitForRequest(/codePanelEditor|@codemirror|codemirror/i)
        await page.evaluate(() => window.__fbe_test.openCodePanel('y'))
        await opened
        await expect(page.locator(DRAWER)).toBeVisible()
        expect(requested.length).toBeGreaterThan(0)
    })

    test('the text caret can be seen against the drawer background', async ({ page }) => {
        await page.evaluate(() => window.__fbe_test.openCodePanel('x = 1\n'))
        const content = page.locator(DRAWER).locator('.cm-content')
        await content.click()

        // The caret is the browser's own, drawn in caret-color ('auto' means the text
        // colour). What it is drawn on is the first ancestor with a background.
        const colours = await content.evaluate(element => {
            const style = getComputedStyle(element)
            let background = ''
            for (let node: Element | null = element; node !== null; node = node.parentElement) {
                const candidate = getComputedStyle(node).backgroundColor
                if (candidate !== 'transparent' && !/^rgba\(.*, 0\)$/.test(candidate)) {
                    background = candidate
                    break
                }
            }
            return {
                caret: style.caretColor === 'auto' ? style.color : style.caretColor,
                background,
            }
        })

        // 3:1 is the WCAG minimum for a non-text element a user must see (1.4.11).
        expect(
            contrastRatio(parseRgb(colours.caret), parseRgb(colours.background)),
            `caret ${colours.caret} on ${colours.background}`
        ).toBeGreaterThanOrEqual(3)
    })
})
