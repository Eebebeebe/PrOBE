import { test, expect } from '@playwright/test'
import { encodeBlueprint as encode, packVersion as version } from './helpers/encode-blueprint'
import { suppressOverlays } from './helpers/overlays'

/*
    Keyboard shortcuts must not fire while the user types into a contenteditable
    element, and must still fire on the canvas.

    The editor's shortcuts are window keydown listeners, and the target of a key
    press inside a contenteditable is the <div>, which is neither an <input> nor a
    <textarea>. Before isEditableTarget() those keys reached the editor: `eqrx12`
    switched modes, Shift+N cleared the blueprint and `i` toggled the info panel.

    Covered: typing into a contenteditable changes nothing observable, and the
    same keys on the canvas still do their job (the control half of the test).

    Runs against the dev server like the rest of tests/ - see CLAUDE.md for the
    two servers that have to be up.
*/

type Page = import('@playwright/test').Page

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

interface EditorSnapshot {
    mode: string
    dialogs: number
    infoPanelActive: boolean
    blueprint: string
}

async function loadChest(page: Page): Promise<void> {
    await suppressOverlays(page)
    await page.goto('/')
    await page.waitForFunction(() => (window as any).__fbe_test !== undefined, { timeout: 60_000 })
    await page.evaluate(async (src: string) => {
        const t = (window as any).__fbe_test
        await t.loadBp(await t.getBlueprintOrBookFromSource(src))
    }, ONE_CHEST)
}

function snapshot(page: Page): Promise<EditorSnapshot> {
    return page.evaluate(async () => {
        const t = (window as any).__fbe_test
        return {
            mode: t.editorMode(),
            dialogs: t.openDialogCount(),
            infoPanelActive:
                document.getElementById('info-panel')?.classList.contains('active') ?? false,
            blueprint: await t.encodeLoaded(),
        }
    })
}

test('typing into a contenteditable leaves the editor untouched', async ({ page }) => {
    await loadChest(page)
    const before = await snapshot(page)
    expect(before.blueprint.length).toBeGreaterThan(0)

    await page.evaluate(() => {
        const div = document.createElement('div')
        div.id = 'ce-probe'
        div.contentEditable = 'true'
        document.body.appendChild(div)
        div.focus()
    })
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('ce-probe')

    // The keys named in the plan: `e`, `q`, `r`, `x`, `1`, `2`, Shift+N and `i`.
    await page.keyboard.type('eqrx12')
    await page.keyboard.press('Shift+N')
    await page.keyboard.press('i')

    expect(await snapshot(page)).toEqual(before)
    // The text really went into the element, so the keys were delivered to it.
    const typed = await page.evaluate(() => document.getElementById('ce-probe')?.textContent ?? '')
    expect(typed).toContain('eqrx12')
})

test('the same keys still reach the editor when focus is on the canvas', async ({ page }) => {
    /*
        Without this, the test above would also pass if the keys were lost
        somewhere else entirely. Focus leaves the contenteditable, so the target is
        the body and the window listeners see the keys as shortcuts.
    */
    await loadChest(page)
    const before = await snapshot(page)

    await page.evaluate(() => {
        const div = document.createElement('div')
        div.id = 'ce-probe'
        div.contentEditable = 'true'
        document.body.appendChild(div)
        div.focus()
        div.blur()
    })
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')

    await page.keyboard.press('i')
    expect((await snapshot(page)).infoPanelActive).toBe(!before.infoPanelActive)

    await page.keyboard.press('Shift+N')
    expect((await snapshot(page)).blueprint).not.toEqual(before.blueprint)
})
