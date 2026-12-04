import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Book } from '../../packages/editor/src/core/index'
import { FactorioApi } from '../../packages/engine/src/factorio-api'
import { BlueprintNotFoundError, UnknownPrototypeError } from '../../packages/engine/src/errors'
import { InvalidRecipeError } from '../../packages/editor/src/core/index'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.2: the global `factorio` object. get_blueprint hands out copies and
    hides the #code book; machines_for_belt answers from the game's numbers:
    an assembling-machine-2 (speed 0.75) on a yellow belt (15 items/s) of
    electronic circuits (0.5 s each) needs exactly 10 machines.
*/

beforeAll(() => {
    loadTestData()
})

const chest = { entity_number: 1, name: 'wooden-chest', position: { x: 0.5, y: 0.5 } }

function book(): Book {
    return new Book({
        item: 'blueprint-book',
        active_index: 0,
        blueprints: [
            { index: 0, blueprint: { item: 'blueprint', label: 'basic_block', entities: [chest] } },
            {
                index: 1,
                blueprint_book: {
                    item: 'blueprint-book',
                    label: '#code',
                    active_index: 0,
                    blueprints: [
                        {
                            index: 0,
                            blueprint: { item: 'blueprint', label: 'hidden', entities: [] },
                        },
                    ],
                },
            },
        ],
    } as never)
}

describe('get_blueprint', () => {
    it('returns a copy of the labelled blueprint', () => {
        const api = new FactorioApi(book())
        const bb = api.get_blueprint('basic_block')
        expect(bb.filter_entity('wooden-chest').count).toBe(1)
    })

    it('changing the copy leaves the book alone', () => {
        const b = book()
        const api = new FactorioApi(b)
        const copy = api.get_blueprint('basic_block')
        copy.label = 'changed'
        expect(copy.label).toBe('changed')
        expect(b.findByLabel('changed')).toBeUndefined()
        expect(api.get_blueprint('basic_block').filter_entity('wooden-chest').count).toBe(1)
    })

    it('does not find a blueprint inside the #code book', () => {
        const api = new FactorioApi(book())
        expect(() => api.get_blueprint('hidden')).toThrow(BlueprintNotFoundError)
    })

    it('throws BlueprintNotFoundError for a label that is not there', () => {
        const api = new FactorioApi(book())
        expect(() => api.get_blueprint('nope')).toThrow(BlueprintNotFoundError)
    })
})

describe('machines_for_belt', () => {
    const api = new FactorioApi()

    it('needs exactly 10 assembling-machine-2s for electronic circuits on a yellow belt', () => {
        expect(
            api.machines_for_belt('transport-belt', 'electronic-circuit', 'assembling-machine-2')
        ).toBe(10)
    })

    it('throws UnknownPrototypeError for something that is not a belt', () => {
        expect(() =>
            api.machines_for_belt('wooden-chest', 'electronic-circuit', 'assembling-machine-2')
        ).toThrow(UnknownPrototypeError)
    })

    it('throws UnknownPrototypeError for an unknown recipe', () => {
        expect(() =>
            api.machines_for_belt('transport-belt', 'no-such-recipe', 'assembling-machine-2')
        ).toThrow(UnknownPrototypeError)
    })

    it('throws InvalidRecipeError for a machine that cannot craft the recipe', () => {
        expect(() =>
            api.machines_for_belt('transport-belt', 'uranium-processing', 'assembling-machine-2')
        ).toThrow(InvalidRecipeError)
    })
})
