import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodeBlueprintString } from './helpers/encode-blueprint'
import { waitForEditor, loadBlueprint } from './helpers/fbe-test-api'
import { CODE_PANEL_SELECTOR } from './helpers/overlays'

/*
    Saving and loading a program's code in the book (plan 4.8), and the blueprint label list
    that replaces the BP Book Index slider.

    The fixture book holds two blueprints, basic_block at the top level and "belt filler" in the
    #code book. The label list therefore has two labels, in that order.

    Save and Load go through the code drawer's store bar. Load reads the program from the book
    (Engine.readProgram); Save writes it back (Engine.saveProgram, which reads it again and
    checks it is byte-identical). The run expectations are the ones in tests/program-run.spec.ts.

    Overlays are not suppressed here on purpose. The label list sits inside the settings pane,
    which suppressOverlays makes click-through, so the labels could not be clicked.
*/

const FIXTURE = join(__dirname, '__fixtures__', 'books', 'basic-builder-program.txt')
const DIALOG = 'dialog[data-probe-dom-ui]'
const RESULT = '.program-result'
const PROGRAM = 'belt filler'
const DRAWER = CODE_PANEL_SELECTOR
const LABELS = '.blueprint-label'

test.describe('program round trip', () => {
    test.beforeEach(async ({ page }) => {
        await waitForEditor(page)
    })

    test('save then load gives byte-identical code, and the program still runs', async ({
        page,
    }) => {
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())

        const drawer = page.locator(DRAWER)
        await page.evaluate(() => window.__fbe_test.openCodePanel(''))
        await expect(drawer).toBeVisible()
        const status = drawer.locator('.code-panel-status')

        // Load the stored program; the name box is filled with the first program in the book.
        // The name box has a datalist, so the browser gives it the combobox role.
        await expect(drawer.getByRole('combobox', { name: 'Program name' })).toHaveValue(PROGRAM)
        await drawer.getByRole('button', { name: 'Load code' }).click()
        await expect(status).toContainText(`Loaded "${PROGRAM}" from the book.`)
        const original = await page.evaluate(() => window.__fbe_test.codePanelText())
        expect(original).toContain('instance')

        // Edit the code with a trailing comment, which leaves the program's behaviour alone, and save it.
        const edited = `${original}\n// saved from the code panel\n`
        await page.evaluate(text => window.__fbe_test.openCodePanel(text), edited)
        await drawer.getByRole('button', { name: 'Save code' }).click()
        await expect(status).toHaveText(`Saved "${PROGRAM}" to the book.`)

        // Clear the drawer, then load the program back from the book.
        await page.evaluate(() => window.__fbe_test.openCodePanel(''))
        expect(await page.evaluate(() => window.__fbe_test.codePanelText())).toBe('')
        await drawer.getByRole('button', { name: 'Load code' }).click()
        await expect(status).toContainText(`Loaded "${PROGRAM}" from the book.`)
        expect(await page.evaluate(() => window.__fbe_test.codePanelText())).toBe(edited)

        // Running the stored program still gives the program-run expectations.
        const pending = page.evaluate(name => window.__fbe_test.runProgram(name), PROGRAM)
        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await page.locator('select[name="belt_type"]').selectOption('fast-transport-belt')
        await page.locator('select[name="recipe"]').selectOption('electronic-circuit')
        await dialog.getByRole('button', { name: 'OK' }).click()
        await pending

        const output = page.locator(`${RESULT} .program-result-output`)
        await expect(output).toBeVisible()
        const entities: { name: string; recipe?: string }[] = decodeBlueprintString(
            await output.inputValue()
        ).blueprint.entities

        expect(entities.length).toBe(400)
        const count = (name: string) => entities.filter(e => e.name === name).length
        expect(count('fast-transport-belt')).toBe(240)
        expect(count('fast-inserter')).toBe(80)
        expect(count('medium-electric-pole')).toBe(40)
        const assemblers = entities.filter(e => e.name === 'assembling-machine-3')
        expect(assemblers.length).toBe(40)
        expect(assemblers.every(e => e.recipe === 'electronic-circuit')).toBe(true)
        await expect(page.locator(`${RESULT} .program-result-status`)).toHaveText(
            'Built 400 entities.'
        )
    })

    test('Run program in the code drawer runs the stored program and shows the result', async ({
        page,
    }) => {
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())
        await page.evaluate(() => window.__fbe_test.openCodePanel(''))
        const drawer = page.locator(DRAWER)
        await expect(drawer).toBeVisible()
        await expect(drawer.getByRole('combobox', { name: 'Program name' })).toHaveValue(PROGRAM)

        await drawer.getByRole('button', { name: 'Run program' }).click()
        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await page.locator('select[name="belt_type"]').selectOption('fast-transport-belt')
        await page.locator('select[name="recipe"]').selectOption('electronic-circuit')
        await dialog.getByRole('button', { name: 'OK' }).click()

        await expect(page.locator(`${RESULT} .program-result-status`)).toHaveText(
            'Built 400 entities.'
        )
        await expect(drawer.locator('.code-panel-status')).toContainText(`Ran "${PROGRAM}"`)
    })

    test('the label list has one label per blueprint and clicking one makes it active', async ({
        page,
    }) => {
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())

        const labels = page.locator(LABELS)
        await expect(labels).toHaveText(['basic_block', 'belt filler'])
        await expect(labels.nth(0)).toHaveClass(/active/)
        expect(
            await page.evaluate(() => window.__fbe_test.blueprintLabels()?.map(l => l.active))
        ).toEqual([true, false])

        await labels.nth(1).click()
        await expect(labels.nth(1)).toHaveClass(/active/)
        await expect(labels.nth(0)).not.toHaveClass(/active/)
        expect(
            await page.evaluate(() => window.__fbe_test.blueprintLabels()?.map(l => l.active))
        ).toEqual([false, true])

        await labels.nth(0).click()
        await expect(labels.nth(0)).toHaveClass(/active/)
    })
})
