import { test, expect } from '@playwright/test'
import { waitForEditor } from './helpers/fbe-test-api'
import { suppressOverlays } from './helpers/overlays'

/*
    The program parameter dialog (plan 4.6). The dropdowns show localised names,
    and what the promise resolves to carries the internal names.

    The expected strings come from packages/exporter/data/output/data.json:
    entities/transport-belt, recipes/electronic-circuit and qualities/uncommon
    each carry the localised_name asserted here.
*/

const SPEC = {
    belt: { type: 'belt_type' },
    recipe: { type: 'assembly_machine_recipe' },
    quality: { type: 'quality' },
}

const DIALOG = 'dialog[data-probe-dom-ui]'

test.describe('param dialog', () => {
    test.beforeEach(async ({ page }) => {
        await suppressOverlays(page)
        await waitForEditor(page)
    })

    test('shows localised option names and resolves to internal names on OK', async ({ page }) => {
        const pending = page.evaluate(spec => window.__fbe_test.openParamDialog(spec), SPEC)

        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()

        await expect(
            dialog.locator('select[name="belt"] option[value="transport-belt"]')
        ).toHaveText('Transport belt')
        await expect(
            dialog.locator('select[name="recipe"] option[value="electronic-circuit"]')
        ).toHaveText('Electronic circuit')
        await expect(dialog.locator('select[name="quality"] option[value="uncommon"]')).toHaveText(
            'Uncommon'
        )

        await page.locator('select[name="belt"]').selectOption('transport-belt')
        await page.locator('select[name="recipe"]').selectOption('electronic-circuit')
        await page.locator('select[name="quality"]').selectOption('uncommon')
        await dialog.getByRole('button', { name: 'OK' }).click()

        expect(await pending).toEqual({
            belt: 'transport-belt',
            recipe: 'electronic-circuit',
            quality: 'uncommon',
        })
        await expect(dialog).toBeHidden()
    })

    test('Cancel resolves to null', async ({ page }) => {
        const pending = page.evaluate(spec => window.__fbe_test.openParamDialog(spec), SPEC)

        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Cancel' }).click()

        expect(await pending).toBeNull()
        await expect(dialog).toBeHidden()
    })

    test('Escape resolves to null', async ({ page }) => {
        const pending = page.evaluate(spec => window.__fbe_test.openParamDialog(spec), SPEC)

        const dialog = page.locator(DIALOG)
        await expect(dialog).toBeVisible()
        await page.keyboard.press('Escape')

        expect(await pending).toBeNull()
        await expect(dialog).toBeHidden()
    })
})
