import { test, expect } from '@playwright/test'
import { encodeBlueprint as encode, packVersion as version } from './helpers/encode-blueprint'

/*
    Untrusted text in toasts (plan step 4.2). The loader warns with the names of
    entities it skipped, and those names come from the imported string. The
    warning toast must show them as text: a name such as
    `<img src=x onerror=...>` must not become an element, and its handler must
    not run.

    The name is not a real prototype, so `stripUnknownPrototypes` drops it and
    `loadWarnings` reports it. That warning is raised by `loadBp`, so the spec
    gets it the same way the app does, through the test hook.
*/

const PAYLOAD = '<img src=x onerror="window.__toastXss = 1">'

const BP = encode({
    item: 'blueprint',
    version: version(2, 0, 55),
    entities: [
        { entity_number: 1, name: 'steel-chest', position: { x: 0.5, y: 0.5 } },
        { entity_number: 2, name: PAYLOAD, position: { x: 2.5, y: 0.5 } },
    ],
})

test('an untrusted name in a warning toast creates no element and runs no handler', async ({
    page,
}) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__fbe_test !== undefined, { timeout: 60_000 })

    await page.evaluate(async (src: string) => {
        const t = window.__fbe_test
        await t.loadBp(await t.getBlueprintOrBookFromSource(src))
    }, BP)

    const toastText = page.locator('.toasts-text', { hasText: 'Skipped 1 unknown entity' })
    await expect(toastText).toHaveCount(1, { timeout: 15_000 })

    // The payload shows up as characters, exactly as it was in the string.
    await expect(toastText).toContainText(PAYLOAD)

    const state = await page.evaluate(() => ({
        imgInToasts: document.querySelectorAll('.toasts-container img').length,
        imgWithPayloadSrc: document.querySelectorAll('img[src="x"]').length,
        handlerRan: (window as unknown as { __toastXss?: unknown }).__toastXss !== undefined,
    }))
    expect(state).toEqual({ imgInToasts: 0, imgWithPayloadSrc: 0, handlerRan: false })
})
