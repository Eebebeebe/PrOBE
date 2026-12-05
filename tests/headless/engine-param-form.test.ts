import { beforeAll, describe, expect, it } from 'vite-plus/test'
import FD, { localisedNameOf } from '../../packages/editor/src/core/factorioData'
import { GuiSpecError } from '../../packages/engine/src/errors'
import { defaultParamTypes } from '../../packages/engine/src/gui-spec'
import { buildParamForm, submitParamForm } from '../../packages/engine/src/param-form'
import { loadTestData } from '../helpers/load-test-data'

/*
    The DOM-free model behind the program parameter dialog (plan 4.6). The
    labels come from the lookup the page passes in; the values stay internal names.
*/

beforeAll(() => {
    loadTestData()
})

const spec = {
    belt: { type: 'belt_type' },
    recipe: { type: 'assembly_machine_recipe' },
    quality: { type: 'quality' },
}

// A stand-in lookup, so these tests check what the model does with labels, not the data.
const labels: Record<string, string> = {
    'belt_type:transport-belt': 'Belt, transport',
    'assembly_machine_recipe:electronic-circuit': 'Circuit, electronic',
    'quality:normal': 'Normal (quality)',
}
const lookup = (type: string, name: string): string => labels[`${type}:${name}`] ?? name

describe('buildParamForm', () => {
    it('gives one field per spec entry, in spec order', () => {
        const fields = buildParamForm(spec, defaultParamTypes(), lookup)
        expect(fields.map(f => f.name)).toEqual(['belt', 'recipe', 'quality'])
        expect(fields.map(f => f.type)).toEqual(['belt_type', 'assembly_machine_recipe', 'quality'])
    })

    it('uses the internal names as option values and the lookup as labels', () => {
        const [belt] = buildParamForm(spec, defaultParamTypes(), lookup)
        expect(belt?.options).toContainEqual({ value: 'transport-belt', label: 'Belt, transport' })
        expect(belt?.options.find(o => o.value === 'fast-transport-belt')?.label).toBe(
            'fast-transport-belt'
        )
    })

    it('asks the lookup with the field type, so the same name can mean different things', () => {
        const seen: [string, string][] = []
        buildParamForm({ q: { type: 'quality' } }, defaultParamTypes(), (type, name) => {
            seen.push([type, name])
            return name
        })
        expect(seen).toContainEqual(['quality', 'normal'])
        expect(seen.every(([type]) => type === 'quality')).toBe(true)
    })

    it('starts each field on its first option', () => {
        const fields = buildParamForm(spec, defaultParamTypes(), lookup)
        for (const field of fields) {
            expect(field.initial).toBe(field.options[0]?.value)
            expect(field.initial).toBeDefined()
        }
    })

    it('labels with the localised names from the data', () => {
        const label = (type: string, name: string): string => {
            if (type === 'belt_type') return localisedNameOf(FD.entities, name)
            if (type === 'assembly_machine_recipe') return localisedNameOf(FD.recipes, name)
            return localisedNameOf(FD.qualities, name)
        }
        const fields = buildParamForm(spec, defaultParamTypes(), label)
        const belt = fields.find(f => f.name === 'belt')
        const recipe = fields.find(f => f.name === 'recipe')
        const quality = fields.find(f => f.name === 'quality')
        expect(belt?.options).toContainEqual({ value: 'transport-belt', label: 'Transport belt' })
        expect(recipe?.options).toContainEqual({
            value: 'electronic-circuit',
            label: 'Electronic circuit',
        })
        expect(quality?.options).toContainEqual({ value: 'uncommon', label: 'Uncommon' })
    })

    it('refuses a spec with an unknown type', () => {
        expect(() =>
            buildParamForm({ x: { type: 'no_such_type' } }, defaultParamTypes(), lookup)
        ).toThrow(GuiSpecError)
    })
})

describe('submitParamForm', () => {
    it('returns the internal names chosen for each field', () => {
        const args = submitParamForm(
            spec,
            { belt: 'transport-belt', recipe: 'electronic-circuit', quality: 'rare' },
            defaultParamTypes()
        )
        expect(args).toEqual({
            belt: 'transport-belt',
            recipe: 'electronic-circuit',
            quality: 'rare',
        })
    })

    it('reports a missing value as GuiSpecError', () => {
        expect(() =>
            submitParamForm(
                spec,
                { belt: 'transport-belt', recipe: 'electronic-circuit' },
                defaultParamTypes()
            )
        ).toThrow(new GuiSpecError('no value for "quality"'))
    })

    it('reports a value the type does not allow as GuiSpecError', () => {
        expect(() =>
            submitParamForm(
                spec,
                { belt: 'wooden-chest', recipe: 'electronic-circuit', quality: 'rare' },
                defaultParamTypes()
            )
        ).toThrow(GuiSpecError)
    })

    it('does not accept a localised label in place of the internal name', () => {
        expect(() =>
            submitParamForm(
                spec,
                { belt: 'Transport belt', recipe: 'electronic-circuit', quality: 'rare' },
                defaultParamTypes()
            )
        ).toThrow(GuiSpecError)
    })
})
