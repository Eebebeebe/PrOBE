import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodeBlueprintString } from './helpers/encode-blueprint'
import { waitForEditor, loadBlueprint } from './helpers/fbe-test-api'
import { suppressOverlays } from './helpers/overlays'

/*
    Running a stored program (plan 4.7). The fixture book holds one blueprint,
    basic_block, and the program "belt filler" (see
    tests/headless/engine-plan-example.test.ts). Its gui() asks for a belt_type and
    a recipe, and instance() pastes one copy of the block per assembler-group that
    a belt can feed.

    The expected numbers come from the block and the plan's rules, not from the
    run:
    - The block has 20 entities: 12 express belts, 4 fast inserters, 2
      assembling-machine-3 and 2 medium poles.
    - A fast belt carries 30 items/s (both lanes). An assembling-machine-2 making
      electronic circuits (0.5 s recipe, speed 0.75) makes 1.5/s. 30 / 1.5 = 20
      copies. (The plan's yellow-belt case, 15 / 1.5 = 10, is the same rule.)
    - So the result has 20 x 20 = 400 entities: 240 fast-transport-belt, 80
      fast-inserter, 40 assembling-machine-3 with electronic-circuit, 40 medium-electric-pole.
*/

const FIXTURE = join(__dirname, '__fixtures__', 'books', 'basic-builder-program.txt')
const DIALOG = 'dialog[data-probe-dom-ui]'
const RESULT = '.program-result'
const PROGRAM = 'belt filler'

test.describe('program run', () => {
    test.beforeEach(async ({ page }) => {
        await suppressOverlays(page)
        await waitForEditor(page)
    })

    test('runs the fixture program and the result decodes to the expected counts and recipes', async ({
        page,
    }) => {
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())

        const pending = page.evaluate(name => window.__fbe_test.runProgram(name), PROGRAM)

        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await page.locator('select[name="belt_type"]').selectOption('fast-transport-belt')
        await page.locator('select[name="recipe"]').selectOption('electronic-circuit')
        await dialog.getByRole('button', { name: 'OK' }).click()
        await pending

        const output = page.locator(`${RESULT} .program-result-output`)
        await expect(output).toBeVisible()
        const decoded = decodeBlueprintString(await output.inputValue()).blueprint
        const entities: { name: string; recipe?: string }[] = decoded.entities

        expect(entities.length).toBe(400)
        const count = (name: string) => entities.filter(e => e.name === name).length
        expect(count('fast-transport-belt')).toBe(240)
        expect(count('fast-inserter')).toBe(80)
        expect(count('medium-electric-pole')).toBe(40)

        const assemblers = entities.filter(e => e.name === 'assembling-machine-3')
        expect(assemblers.length).toBe(40)
        expect(assemblers.every(e => e.recipe === 'electronic-circuit')).toBe(true)
        expect(entities.filter(e => e.recipe !== undefined).length).toBe(40)

        await expect(page.locator(RESULT)).toBeVisible()
        await expect(page.locator(`${RESULT} .program-result-status`)).toHaveText(
            'Built 400 entities.'
        )
    })

    test('Cancel runs nothing and shows no result', async ({ page }) => {
        await loadBlueprint(page, readFileSync(FIXTURE, 'utf8').trim())

        const pending = page.evaluate(name => window.__fbe_test.runProgram(name), PROGRAM)

        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Cancel' }).click()
        await pending

        await expect(dialog).toBeHidden()
        await expect(page.locator(RESULT)).toBeHidden()
    })
})
