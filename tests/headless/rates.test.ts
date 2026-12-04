import { beforeAll, describe, expect, it } from 'vite-plus/test'
import FD from '../../packages/editor/src/core/factorioData'
import {
    beltItemsPerSecond,
    craftingSpeed,
    craftsPerSecond,
    DEFAULT_CRAFTING_TIME,
    itemsPerSecond,
    machinesForBelt,
} from '../../packages/editor/src/core/rates'
import { loadTestData } from '../helpers/load-test-data'

/*
    core/rates.ts: production rates without quality. The expected values are
    worked out from the game's own numbers in the prototypes: a 0.5 s
    electronic circuit, an assembling-machine-2 at speed 0.75, a yellow belt
    at speed 0.03125, and uranium-processing at a 0.7 % chance of U-235.
*/

beforeAll(() => {
    loadTestData()
})

const recipe = (name: string) => {
    const r = FD.recipes[name]
    if (r === undefined) throw new Error(`no recipe ${name}`)
    return r
}

describe('craftsPerSecond', () => {
    it('divides machine speed by energy_required', () => {
        expect(craftsPerSecond(recipe('electronic-circuit'), 0.75)).toBeCloseTo(1.5, 12)
    })

    it('defaults to 0.5 s when the recipe names no energy_required', () => {
        const bare = { ...recipe('electronic-circuit') } as Record<string, unknown>
        delete bare.energy_required
        expect(craftsPerSecond(bare as never, 1)).toBeCloseTo(1 / DEFAULT_CRAFTING_TIME, 12)
    })
})

describe('itemsPerSecond', () => {
    it('gives a yield the expected amount: 0.7 % of a craft is U-235', () => {
        // Centrifuge at speed 1, 12 s per craft, 0.007 chance of U-235 per craft.
        expect(itemsPerSecond(recipe('uranium-processing'), 1, 'uranium-235')).toBeCloseTo(
            0.007 / 12,
            12
        )
    })

    it('counts fluid results the same way', () => {
        // 100 crude to 45 petroleum in 5 s, at speed 1: 9 per second.
        expect(itemsPerSecond(recipe('basic-oil-processing'), 1, 'petroleum-gas')).toBeCloseTo(
            9,
            12
        )
    })

    it('is zero for a product the recipe does not make', () => {
        expect(itemsPerSecond(recipe('electronic-circuit'), 1, 'iron-plate')).toBe(0)
    })
})

describe('machinesForBelt', () => {
    it('needs exactly 10 assembling-machine-2s to fill a yellow belt with electronic circuits', () => {
        const perMachine = craftsPerSecond(recipe('electronic-circuit'), 0.75)
        const transportBelt = FD.entities['transport-belt'] as { speed?: unknown } | undefined
        if (typeof transportBelt?.speed !== 'number') {
            throw new Error('no transport-belt speed in the data')
        }
        const belt = beltItemsPerSecond(transportBelt.speed)
        expect(belt).toBeCloseTo(15, 12)
        expect(machinesForBelt(perMachine, belt)).toBe(10)
    })

    it('rounds up a partial machine', () => {
        expect(machinesForBelt(4, 15)).toBe(4)
        expect(machinesForBelt(5, 15)).toBe(3)
        expect(machinesForBelt(4.5, 15)).toBe(4)
    })
})

describe('craftingSpeed', () => {
    it('multiplies the base speed by one plus the module bonus', () => {
        expect(craftingSpeed(0.75, 0.2 + 0.2)).toBeCloseTo(0.75 * 1.4, 12)
        expect(craftingSpeed(0.75, 0)).toBe(0.75)
    })
})
