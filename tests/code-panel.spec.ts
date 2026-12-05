import { test, expect } from '@playwright/test'
import { encodeBlueprint as encode, packVersion as version } from './helpers/encode-blueprint'
import { waitForEditor, loadBlueprint } from './helpers/fbe-test-api'
import { suppressOverlays, CODE_PANEL_SELECTOR } from './helpers/overlays'

/*
    The code drawer (PLAN.md 4.5): a CodeMirror editor in a right-side drawer that
    is data-probe-dom-ui, loaded on first open.

    Three things are pinned here:
    - keys typed into the drawer's editor never reach the editor's keybinds, and
      Escape closes the drawer;
    - the drawer covers only its own width, so a canvas click left of it still
      hits the canvas;
    - the CodeMirror chunk is not requested until the drawer is first opened.
*/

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
})
