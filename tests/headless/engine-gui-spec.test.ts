import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { GuiSpecError } from '../../packages/engine/src/errors'
import {
    defaultParamTypes,
    fieldsToArgs,
    specToFields,
    validateSpec,
} from '../../packages/engine/src/gui-spec'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.3: the GUI spec from the user's example program. A value is accepted
    only if its type allows it, and a spec that names no known type is refused.
*/

beforeAll(() => {
    loadTestData()
})

const spec = {
    belt_type: { type: 'belt_type' },
    recipe: { type: 'assembly_machine_recipe' },
}

describe('validateSpec', () => {
    it('accepts the example spec', () => {
        expect(validateSpec(spec, defaultParamTypes())).toEqual(spec)
    })

    it('refuses a field with an unknown type', () => {
        expect(() => validateSpec({ x: { type: 'no_such_type' } }, defaultParamTypes())).toThrow(
            GuiSpecError
        )
    })

    it('refuses a field with no type', () => {
        expect(() => validateSpec({ x: {} }, defaultParamTypes())).toThrow(GuiSpecError)
    })

    it('refuses something that is not an object', () => {
        expect(() => validateSpec([], defaultParamTypes())).toThrow(GuiSpecError)
    })
})

describe('quality type', () => {
    const qualitySpec = { q: { type: 'quality' } }

    it('is a known type that validates a spec', () => {
        expect(validateSpec(qualitySpec, defaultParamTypes())).toEqual(qualitySpec)
    })

    it('accepts a valid quality name', () => {
        expect(fieldsToArgs(qualitySpec, { q: 'rare' }, defaultParamTypes())).toEqual({
            q: 'rare',
        })
    })

    it('rejects an unknown quality name with GuiSpecError', () => {
        expect(() =>
            fieldsToArgs(qualitySpec, { q: 'no-such-quality' }, defaultParamTypes())
        ).toThrow(GuiSpecError)
    })

    it('rejects a missing quality value with GuiSpecError', () => {
        expect(() => fieldsToArgs(qualitySpec, {}, defaultParamTypes())).toThrow(GuiSpecError)
    })

    it('offers the non-hidden qualities', () => {
        const [field] = specToFields(qualitySpec, defaultParamTypes())
        expect(field?.options).toEqual(expect.arrayContaining(['normal', 'uncommon', 'legendary']))
        expect(field?.options).not.toContain('quality-unknown')
    })

    it('round-trips a quality through specToFields and fieldsToArgs', () => {
        const types = defaultParamTypes()
        const [field] = specToFields(qualitySpec, types)
        const value = field?.options[0] ?? ''
        expect(value).not.toBe('')
        expect(fieldsToArgs(qualitySpec, { q: value }, types)).toEqual({ q: value })
    })
})

describe('specToFields', () => {
    it('offers the belts and the assembling-machine recipes', () => {
        const fields = specToFields(spec, defaultParamTypes())
        const belt = fields.find(f => f.name === 'belt_type')
        const recipe = fields.find(f => f.name === 'recipe')
        expect(belt?.options).toContain('transport-belt')
        expect(belt?.options).not.toContain('wooden-chest')
        expect(recipe?.options).toContain('electronic-circuit')
    })
})

describe('fieldsToArgs', () => {
    it('returns the values when each one fits its type', () => {
        const args = fieldsToArgs(
            spec,
            { belt_type: 'transport-belt', recipe: 'electronic-circuit' },
            defaultParamTypes()
        )
        expect(args).toEqual({ belt_type: 'transport-belt', recipe: 'electronic-circuit' })
    })

    it('refuses a belt that is not a belt', () => {
        expect(() =>
            fieldsToArgs(
                spec,
                { belt_type: 'wooden-chest', recipe: 'electronic-circuit' },
                defaultParamTypes()
            )
        ).toThrow(GuiSpecError)
    })

    it('refuses a missing value', () => {
        expect(() =>
            fieldsToArgs(spec, { belt_type: 'transport-belt' }, defaultParamTypes())
        ).toThrow(GuiSpecError)
    })
})
