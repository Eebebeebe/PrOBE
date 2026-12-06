import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { waitForEditor, loadBlueprint } from './helpers/fbe-test-api'
import { suppressOverlays } from './helpers/overlays'

/*
    Plan 4.4: the production build runs the sandbox worker. This spec drives a
    built copy, not the dev server, so a worker that only works under Vite's dev
    bundling fails here.

    Run it against a build served on a port you started (nothing is started here):
        cd packages/website && npx vp build
        cd packages/website && npx vp preview --port <free port> --strictPort
        FBE_BASE_URL=http://127.0.0.1:<free port> npx playwright test tests/worker-production-build.spec.ts

    The page asks the worker to describe "belt filler" (the dialog's selects come from
    that GuiSpec), then to run it (the output comes back). The page's worker list must
    contain the sandbox worker chunk that the build emitted, so the check is on the
    built file, not on whatever the dev server would have served.
*/

const FIXTURE = join(__dirname, '__fixtures__', 'books', 'program-endless-loop.txt')
const DIALOG = 'dialog[data-probe-dom-ui]'
const RESULT = '.program-result'
const SANDBOX_WORKER = /\/assets\/sandbox\.worker-[^/]+\.js$/

test.describe('production build', () => {
    // Needs a built copy on a port the user started; the dev server would not emit the chunk.
    test.skip(!process.env.FBE_BASE_URL, 'set FBE_BASE_URL to a served production build')

    test('the sandbox worker chunk answers describe and run', async ({ page }) => {
        const workers: string[] = []
        page.on('worker', worker => workers.push(worker.url()))

        await suppressOverlays(page)
        await waitForEditor(page)
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())

        const building = page.evaluate(name => window.__fbe_test.runProgram(name), 'belt filler')

        // describe: the worker's GuiSpec builds the dialog's controls.
        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await expect(page.locator('select[name="belt_type"]')).toBeVisible()

        // run: the worker's blueprint comes back into the result box.
        await page.locator('select[name="belt_type"]').selectOption('fast-transport-belt')
        await page.locator('select[name="recipe"]').selectOption('electronic-circuit')
        await dialog.getByRole('button', { name: 'OK' }).click()
        await building

        await expect(page.locator(`${RESULT} .program-result-output`)).toBeVisible()
        await expect(page.locator(`${RESULT} .program-result-status`)).not.toContainText(
            'was stopped'
        )

        expect(workers.some(url => SANDBOX_WORKER.test(url))).toBe(true)
    })
})
