import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodeBlueprintString } from './helpers/encode-blueprint'
import { waitForEditor, loadBlueprint } from './helpers/fbe-test-api'
import { suppressOverlays } from './helpers/overlays'

/*
    The browser sandbox (plan 3c.7 and 4.4). Programs run in a module worker
    (sandbox.worker.ts), so a program that loops forever cannot freeze the page.

    The fixture book holds two programs (see tests/headless/engine-browser-transport.test.ts
    and the note in the report that made it): "belt filler", the program from
    basic-builder-program.txt, and "endless loop", whose instance() is
    `while (true) {}`. The timeout the page sets is 10 s (PROGRAM_TIMEOUT_MS in
    programController.ts); the error must reach the result box within that plus 500 ms.
*/

const FIXTURE = join(__dirname, '__fixtures__', 'books', 'program-endless-loop.txt')
const DIALOG = 'dialog[data-probe-dom-ui]'
const RESULT = '.program-result'
const STATUS = `${RESULT} .program-result-status`
const TIMEOUT_MS = 10_000
const GRACE_MS = 500

/** Resolves on the next animation frame. A page whose main thread is busy never gets one. */
const nextFrame = (page: Page) =>
    page.evaluate(() => new Promise<boolean>(resolve => requestAnimationFrame(() => resolve(true))))

test.describe('program sandbox', () => {
    test.beforeEach(async ({ page }) => {
        await suppressOverlays(page)
        await waitForEditor(page)
    })

    test('an endless loop gives a timeout error in time, and the canvas stays responsive', async ({
        page,
    }) => {
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())

        const pending = page.evaluate(name => window.__fbe_test.runProgram(name), 'endless loop')

        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'OK' }).click()

        // The run is still going, and the page still paints: a frame arrives while the worker loops.
        expect(await nextFrame(page)).toBe(true)
        expect(await nextFrame(page)).toBe(true)
        await expect(page.locator(STATUS)).not.toHaveText(/ran past/)

        await expect(page.locator(STATUS)).toContainText(`ran past ${TIMEOUT_MS} ms`, {
            timeout: TIMEOUT_MS + GRACE_MS,
        })
        await pending

        await expect(page.locator(RESULT)).toBeVisible()
        await expect(page.locator(`${RESULT} .program-result-output`)).toBeHidden()
    })

    test('the next run gets a fresh worker and builds its blueprint', async ({ page }) => {
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())

        const looping = page.evaluate(name => window.__fbe_test.runProgram(name), 'endless loop')
        await expect(page.locator(DIALOG)).toBeVisible()
        await page.locator(DIALOG).getByRole('button', { name: 'OK' }).click()
        await expect(page.locator(STATUS)).toContainText('was stopped', {
            timeout: TIMEOUT_MS + GRACE_MS,
        })
        await looping

        const building = page.evaluate(name => window.__fbe_test.runProgram(name), 'belt filler')
        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await page.locator('select[name="belt_type"]').selectOption('fast-transport-belt')
        await page.locator('select[name="recipe"]').selectOption('electronic-circuit')
        await dialog.getByRole('button', { name: 'OK' }).click()
        await building

        const output = page.locator(`${RESULT} .program-result-output`)
        await expect(output).toBeVisible()
        const entities: { name: string }[] = decodeBlueprintString(await output.inputValue())
            .blueprint.entities
        expect(entities.length).toBe(400)
        await expect(page.locator(STATUS)).toHaveText('Built 400 entities.')
    })
})
