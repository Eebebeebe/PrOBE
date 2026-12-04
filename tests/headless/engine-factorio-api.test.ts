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

/*
    Plan 3c.2, quality-free part. Hand checks, from data.json:
    - belt speed x 60 ticks x 4 items per tile per lane x 2 lanes = speed x 480.
      transport-belt 0.03125 -> 15/s; fast-transport-belt 0.0625 -> 30/s;
      express-transport-belt 0.09375 -> 45/s.
    - rate = crafting_speed / energy_required x amount. electronic-circuit has no
      energy_required (0.5 s), output 1. assembling-machine-1 speed 0.5 -> 1/s;
      assembling-machine-2 speed 0.75 -> 1.5/s.
    - advanced-circuit energy 6 s, output 1: assembling-machine-2 -> 0.75 / 6 = 0.125/s.
    - iron-gear-wheel has no energy_required (0.5 s), output 1: assembling-machine-1 -> 1/s.
    - electronic-circuit on a yellow belt with assembling-machine-1: 15 / 1 = 15 machines.
*/
describe('qualities', () => {
    it('lists the pickable qualities from normal up, without quality-unknown', () => {
        expect(new FactorioApi().qualities()).toEqual([
            'normal',
            'uncommon',
            'rare',
            'epic',
            'legendary',
        ])
    })
})

describe('belt', () => {
    const api = new FactorioApi()

    it('gives the yellow belt 15 items per second', () => {
        expect(api.belt('transport-belt').throughput).toBe(15)
    })

    it('gives the fast belt 30 items per second', () => {
        expect(api.belt('fast-transport-belt').throughput).toBe(30)
    })

    it('gives the express belt 45 items per second', () => {
        expect(api.belt('express-transport-belt').throughput).toBe(45)
    })

    it('keeps the name it was asked for', () => {
        expect(api.belt('transport-belt').name).toBe('transport-belt')
    })

    it('throws UnknownPrototypeError for something that is not a transport belt', () => {
        expect(() => api.belt('wooden-chest')).toThrow(UnknownPrototypeError)
        expect(() => api.belt('underground-belt')).toThrow(UnknownPrototypeError)
    })

    it('throws UnknownPrototypeError for a name the game data does not have', () => {
        expect(() => api.belt('no-such-belt')).toThrow(UnknownPrototypeError)
    })
})

describe('recipe(name).rate(machine)', () => {
    const api = new FactorioApi()

    it('gives electronic circuits 1.5 per second from an assembling-machine-2', () => {
        expect(api.recipe('electronic-circuit').rate('assembling-machine-2')).toBe(1.5)
    })

    it('gives electronic circuits 1 per second from an assembling-machine-1', () => {
        expect(api.recipe('electronic-circuit').rate('assembling-machine-1')).toBe(1)
    })

    it('gives advanced circuits 0.125 per second from an assembling-machine-2', () => {
        expect(api.recipe('advanced-circuit').rate('assembling-machine-2')).toBe(0.125)
    })

    it('gives iron gear wheels 1 per second from an assembling-machine-1', () => {
        expect(api.recipe('iron-gear-wheel').rate('assembling-machine-1')).toBe(1)
    })

    it('agrees with machines_for_belt: 15 / 1 = 15 assembling-machine-1s on a yellow belt', () => {
        expect(
            api.machines_for_belt('transport-belt', 'electronic-circuit', 'assembling-machine-1')
        ).toBe(15)
    })

    it('throws UnknownPrototypeError for a recipe the game data does not have', () => {
        expect(() => api.recipe('no-such-recipe')).toThrow(UnknownPrototypeError)
    })

    it('throws UnknownPrototypeError for a machine that is not a crafting machine', () => {
        expect(() => api.recipe('electronic-circuit').rate('wooden-chest')).toThrow(
            UnknownPrototypeError
        )
        expect(() => api.recipe('electronic-circuit').rate('transport-belt')).toThrow(
            UnknownPrototypeError
        )
    })

    it('throws InvalidRecipeError for a machine that cannot craft the recipe', () => {
        expect(() => api.recipe('uranium-processing').rate('assembling-machine-2')).toThrow(
            InvalidRecipeError
        )
    })
})
