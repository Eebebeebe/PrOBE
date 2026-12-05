import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import {
    BEACON_DISTRIBUTION_EFFECTIVITY,
    BEACON_EFFECTIVITY_BONUS_PER_LEVEL,
    QUALITY_BONUS_PER_LEVEL,
    beaconEffectivity,
    moduleConsumptionBonus,
    moduleSpeedBonus,
    qualifiedCraftingSpeed,
    qualityMultiplier,
    scaledModuleEffect,
} from '../../packages/editor/src/core/rates'
import FD, { isModule } from '../../packages/editor/src/core/factorioData'
import { Blueprint, InvalidQualityError } from '../../packages/editor/src/core/index'
import { FactorioApi } from '../../packages/engine/src/factorio-api'
import { EntityQuery } from '../../packages/engine/src/entity-query'
import { ScriptEntity } from '../../packages/engine/src/script-entity'
import type { IEntity } from '../../packages/editor/src/types'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 5.Q4: quality in the rates. The constants in core/rates.ts are copies
    of tools/oracle/fixtures/quality.json (Factorio 2.1.25); the first block
    fails if they drift from the fixture. The rest checks the numbers the
    fixture gives for assembling-machine-3 (base crafting speed 1.25), and the
    module and beacon rules.
*/

const FIXTURE = JSON.parse(readFileSync('tools/oracle/fixtures/quality.json', 'utf8')) as {
    qualities: Record<string, { level: number; crafting_machine_speed_multiplier: number }>
    craftingSpeed: Record<string, Record<string, { entity_crafting_speed: number }>>
    beacon: {
        distribution_effectivity: number
        distribution_effectivity_bonus_per_quality_level: number
    }
}

const LEVELS: [string, number][] = [
    ['normal', 0],
    ['uncommon', 1],
    ['rare', 2],
    ['epic', 3],
    ['legendary', 5],
]

beforeAll(() => {
    loadTestData()
})

describe('constants tie to the fixture', () => {
    it('QUALITY_BONUS_PER_LEVEL gives every measured crafting multiplier', () => {
        for (const [name, level] of LEVELS) {
            const measured = FIXTURE.qualities[name]?.crafting_machine_speed_multiplier
            expect(FIXTURE.qualities[name]?.level).toBe(level)
            expect(qualityMultiplier(level)).toBeCloseTo(measured ?? NaN, 12)
        }
        expect(QUALITY_BONUS_PER_LEVEL).toBe(0.3)
    })

    it('the beacon base effectivity and per-level bonus equal the fixture', () => {
        expect(BEACON_DISTRIBUTION_EFFECTIVITY).toBe(FIXTURE.beacon.distribution_effectivity)
        expect(BEACON_EFFECTIVITY_BONUS_PER_LEVEL).toBe(
            FIXTURE.beacon.distribution_effectivity_bonus_per_quality_level
        )
    })

    it('the assembling-machine-3 speeds equal the fixture at every level', () => {
        const base = (FD.entities['assembling-machine-3'] as unknown as { crafting_speed: number })
            .crafting_speed
        expect(base).toBe(1.25)
        for (const [name, level] of LEVELS) {
            const measured =
                FIXTURE.craftingSpeed['assembling-machine-3']?.[name]?.entity_crafting_speed
            expect(qualifiedCraftingSpeed(base, { machineLevel: level })).toBeCloseTo(
                measured ?? NaN,
                12
            )
        }
    })
})

describe('assembling-machine-3 crafting speed by quality', () => {
    const base = 1.25
    it('is 1.25 / 1.625 / 2.0 / 2.375 / 3.125 at levels 0 / 1 / 2 / 3 / 5', () => {
        // base 1.25 × (1 + 0.3 × level): 1.25×1, 1.25×1.3, 1.25×1.6, 1.25×1.9, 1.25×2.5
        const speeds = [0, 1, 2, 3, 5].map(machineLevel =>
            qualifiedCraftingSpeed(base, { machineLevel })
        )
        expect(speeds).toEqual([1.25, 1.625, 2, 2.375, 3.125].map(v => expect.closeTo(v, 12)))
    })
})

describe('module effects', () => {
    it('scales a positive speed effect by the module quality multiplier', () => {
        // speed-module-3 speed +0.5 at rare (level 2): 0.5 × 1.6 = 0.8
        expect(scaledModuleEffect(0.5, 2)).toBeCloseTo(0.8, 12)
        expect(moduleSpeedBonus([{ speed: 0.5, level: 2 }])).toBeCloseTo(0.8, 12)
    })

    it('scales a positive consumption effect too', () => {
        // speed-module-3 consumption +0.7 at legendary (level 5): 0.7 × 2.5 = 1.75
        expect(moduleConsumptionBonus([{ consumption: 0.7, level: 5 }])).toBeCloseTo(1.75, 12)
    })

    it('does not scale a negative effect', () => {
        expect(scaledModuleEffect(-0.2, 5)).toBe(-0.2)
        expect(moduleConsumptionBonus([{ consumption: -0.5, level: 5 }])).toBe(-0.5)
    })

    it('floors the consumption bonus at -0.8', () => {
        // Two efficiency modules at -0.5 each: -1.0 unscaled, so floored to -0.8.
        expect(
            moduleConsumptionBonus([
                { consumption: -0.5, level: 0 },
                { consumption: -0.5, level: 5 },
            ])
        ).toBe(-0.8)
    })
})

describe('beacon effectivity', () => {
    it('is 1.5 at normal and 2.5 at legendary, from 1.5 + 0.2 × level', () => {
        expect(beaconEffectivity(0)).toBeCloseTo(1.5, 12)
        expect(beaconEffectivity(5)).toBeCloseTo(2.5, 12)
    })
})

describe('recipe(name).rate(machine, { quality, includeBeacons, ... })', () => {
    const api = new FactorioApi()
    // electronic-circuit takes 0.5 s, so the rate is 2 × crafting speed.
    // assembling-machine-3 speeds: 1.25, 1.625, 2, 2.375, 3.125 -> rates 2.5, 3.25, 4, 4.75, 6.25.
    const circuit = (quality?: string) =>
        api.recipe('electronic-circuit').rate('assembling-machine-3', { quality })

    it('gives the AM3 rates by quality: normal 2.5, legendary 6.25', () => {
        expect(circuit('normal')).toBeCloseTo(2.5, 12)
        expect(circuit('uncommon')).toBeCloseTo(3.25, 12)
        expect(circuit('rare')).toBeCloseTo(4, 12)
        expect(circuit('epic')).toBeCloseTo(4.75, 12)
        expect(circuit('legendary')).toBeCloseTo(6.25, 12)
    })

    it('with no options equals normal quality with no beacons', () => {
        expect(api.recipe('electronic-circuit').rate('assembling-machine-3')).toBe(
            circuit('normal')
        )
    })

    it('throws InvalidQualityError for an unknown quality', () => {
        expect(() => circuit('mythic')).toThrow(InvalidQualityError)
    })

    it('with includeBeacons off, the beacon option changes nothing', () => {
        const off = api.recipe('electronic-circuit').rate('assembling-machine-3', {
            beaconModules: ['speed-module-3'],
        })
        expect(off).toBeCloseTo(2.5, 12)
    })

    it('with includeBeacons on, one beacon with a normal speed-module-3 multiplies the speed by 1.75', () => {
        // Beacon at normal: effectivity 1.5. Speed-module-3 speed +0.5 at normal.
        // Speed bonus = 0.5 × 1.5 = 0.75, so speed = 1.25 × (1 + 0.75) = 2.1875.
        // Rate = 2 × 2.1875 = 4.375. Factor to the off value 2.5: 4.375 / 2.5 = 1.75 = 1 + 0.5 × 1.5.
        const on = api.recipe('electronic-circuit').rate('assembling-machine-3', {
            includeBeacons: true,
            beaconModules: ['speed-module-3'],
        })
        expect(on).toBeCloseTo(4.375, 12)
        expect(on / circuit('normal')).toBeCloseTo(1.75, 12)
    })

    it('a legendary beacon raises the factor: effectivity 2.5, so 1 + 0.5 × 2.5 = 2.25', () => {
        // Speed = 1.25 × (1 + 0.5 × 2.5) = 2.8125; rate = 5.625; factor to 2.5 is 2.25.
        const on = api.recipe('electronic-circuit').rate('assembling-machine-3', {
            includeBeacons: true,
            beaconModules: ['speed-module-3'],
            beaconQuality: 'legendary',
        })
        expect(on).toBeCloseTo(5.625, 12)
        expect(on / circuit('normal')).toBeCloseTo(2.25, 12)
    })

    it('throws UnknownPrototypeError for a beacon module that is not a module', () => {
        expect(() =>
            api.recipe('electronic-circuit').rate('assembling-machine-3', {
                includeBeacons: true,
                beaconModules: ['iron-plate'],
            })
        ).toThrow()
    })

    it('machines_for_belt passes the options through', () => {
        // 15 items/s yellow belt; AM3 at legendary makes 6.25/s, so 15 / 6.25 = 2.4 -> 3 machines.
        expect(
            api.machines_for_belt('transport-belt', 'electronic-circuit', 'assembling-machine-3', {
                quality: 'legendary',
            })
        ).toBe(3)
    })
})

describe('upgrade_all with a quality option', () => {
    function setup(entities: IEntity[]): { bp: Blueprint; query: () => EntityQuery } {
        const bp = new Blueprint({ entities })
        const query = () => new EntityQuery(bp.entities.valuesArray().map(e => new ScriptEntity(e)))
        return { bp, query }
    }
    const belt = (): IEntity => ({
        entity_number: 1,
        name: 'transport-belt',
        position: { x: 0.5, y: 0.5 },
        direction: 0,
    })

    it('sets normal quality', () => {
        const { query } = setup([belt()])
        query().upgrade_all('fast-transport-belt', { quality: 'normal' })
        const after = query().first()
        expect([after.name, after.quality]).toEqual(['fast-transport-belt', 'normal'])
    })

    it('sets legendary quality', () => {
        const { query } = setup([belt()])
        query().upgrade_all('fast-transport-belt', { quality: 'legendary' })
        const after = query().first()
        expect([after.name, after.quality]).toEqual(['fast-transport-belt', 'legendary'])
    })

    it('throws InvalidQualityError for an unknown quality and leaves the belt as it was', () => {
        const { query } = setup([belt()])
        expect(() => query().upgrade_all('fast-transport-belt', { quality: 'mythic' })).toThrow(
            InvalidQualityError
        )
        expect([query().first().name, query().first().quality]).toEqual([
            'transport-belt',
            'normal',
        ])
    })
})

describe('module prototype used by the engine', () => {
    it('speed-module-3 is a module with speed +0.5 and consumption +0.7', () => {
        const item = FD.items['speed-module-3']
        expect(item !== undefined && isModule(item)).toBe(true)
        expect(item && 'effect' in item ? item.effect : undefined).toMatchObject({
            speed: 0.5,
            consumption: 0.7,
        })
    })
})
