import { beforeAll, describe, expect, it } from 'vite-plus/test'
import {
    Blueprint,
    IncompatibleUpgradeError,
    InvalidQualityError,
} from '../../packages/editor/src/core/index'
import type { IEntity } from '../../packages/editor/src/types'
import { EntityQuery } from '../../packages/engine/src/entity-query'
import { UnknownPrototypeError } from '../../packages/engine/src/errors'
import { ScriptEntity } from '../../packages/engine/src/script-entity'
import { upgradeResolver } from '../../packages/engine/src/upgrade-resolver'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.2 and section 7 item 8: tier upgrades in the script API.

    The tier order comes from the game data's next_upgrade chains, per family:
    transport belts, underground belts and splitters. upgrade_all maps each
    entity to the tier of the target within its own family, keeps type and
    quality, and refuses a change that the core's setName refuses.

    Downgrading an express underground pair to yellow is refused with
    IncompatibleUpgradeError when the partner is further than yellow reaches
    (5 tiles). The refusal leaves the pair as it was. A query whose first pair
    can be downgraded is put back when the second cannot.
*/

beforeAll(() => {
    loadTestData()
})

/** The core blueprint and a query over its live entities, so reads see the changes. */
function setup(entities: IEntity[]): { bp: Blueprint; query: (name?: string) => EntityQuery } {
    const bp = new Blueprint({ entities })
    const query = (name?: string) =>
        new EntityQuery(
            bp.entities
                .valuesArray()
                .filter(e => name === undefined || matches(e, name))
                .map(e => new ScriptEntity(e))
        )
    return { bp, query }
}

/** Every tier of the belt, underground and splitter families, as a type; otherwise a name or a type. */
function matches(e: { name: string; type: string }, selector: string): boolean {
    if (selector === 'belt')
        return ['transport-belt', 'underground-belt', 'splitter'].includes(e.type)
    return e.name === selector || e.type === selector
}

function serialized(bp: Blueprint): IEntity[] {
    return bp.serialize().entities ?? []
}

function byNumber(bp: Blueprint, n: number): IEntity {
    const e = serialized(bp).find(x => x.entity_number === n)
    if (!e) throw new Error(`entity ${n} missing`)
    return e
}

// Directions are 16ths: east is 4. Input at x=0.5, output `gap` tiles east.
function undergroundPair(first: number, name: string, gap: number, quality?: string): IEntity[] {
    const base = { name, direction: 4, quality }
    return [
        {
            ...base,
            entity_number: first,
            position: { x: 0.5, y: first * 2 + 0.5 },
            type: 'input',
        },
        {
            ...base,
            entity_number: first + 1,
            position: { x: 0.5 + gap, y: first * 2 + 0.5 },
            type: 'output',
        },
    ]
}

describe('UpgradeResolver', () => {
    it('orders each family by next_upgrade: transport, fast, express, turbo', () => {
        const resolver = upgradeResolver()
        expect(resolver.tiersOf('transport-belt')).toEqual([
            'transport-belt',
            'fast-transport-belt',
            'express-transport-belt',
            'turbo-transport-belt',
        ])
        expect(resolver.tiersOf('underground-belt')).toEqual([
            'underground-belt',
            'fast-underground-belt',
            'express-underground-belt',
            'turbo-underground-belt',
        ])
        expect(resolver.tiersOf('splitter')).toEqual([
            'splitter',
            'fast-splitter',
            'express-splitter',
            'turbo-splitter',
        ])
    })

    it('keeps the three families apart and gives each tier its next one', () => {
        const resolver = upgradeResolver()
        expect(resolver.familyOf('fast-underground-belt')).toBe('underground-belt')
        expect(resolver.familyOf('express-splitter')).toBe('splitter')
        expect(resolver.next('fast-transport-belt')).toBe('express-transport-belt')
        expect(resolver.next('express-underground-belt')).toBe('turbo-underground-belt')
        expect(resolver.next('turbo-transport-belt')).toBeUndefined()
    })

    it('maps a target tier onto the same tier of the entity own family', () => {
        const resolver = upgradeResolver()
        expect(resolver.equivalent('transport-belt', 'fast-transport-belt')).toBe(
            'fast-transport-belt'
        )
        expect(resolver.equivalent('underground-belt', 'fast-transport-belt')).toBe(
            'fast-underground-belt'
        )
        expect(resolver.equivalent('splitter', 'turbo-transport-belt')).toBe('turbo-splitter')
    })

    it('throws UnknownPrototypeError for a target that is not a tier, or an entity with none', () => {
        const resolver = upgradeResolver()
        expect(() => resolver.equivalent('transport-belt', 'assembling-machine-2')).toThrow(
            UnknownPrototypeError
        )
        expect(() => resolver.equivalent('assembling-machine-1', 'fast-transport-belt')).toThrow(
            UnknownPrototypeError
        )
    })
})

describe('EntityQuery.upgrade_all', () => {
    it('upgrades belts, undergrounds and splitters by tier, keeping type and quality', () => {
        const { bp, query } = setup([
            {
                entity_number: 1,
                name: 'transport-belt',
                position: { x: 0.5, y: 0.5 },
                quality: 'uncommon',
            },
            ...undergroundPair(2, 'underground-belt', 4, 'rare'),
            {
                entity_number: 4,
                name: 'splitter',
                position: { x: 0.5, y: 10 },
                direction: 4,
                quality: 'epic',
            },
        ])

        query('belt').upgrade_all('fast-transport-belt')

        const belt = byNumber(bp, 1)
        expect([belt.name, belt.quality]).toEqual(['fast-transport-belt', 'uncommon'])
        expect(byNumber(bp, 2)).toMatchObject({
            name: 'fast-underground-belt',
            type: 'input',
            quality: 'rare',
        })
        expect(byNumber(bp, 3)).toMatchObject({
            name: 'fast-underground-belt',
            type: 'output',
            quality: 'rare',
        })
        const splitter = byNumber(bp, 4)
        expect([splitter.name, splitter.quality]).toEqual(['fast-splitter', 'epic'])
    })

    it('goes up and down the tiers', () => {
        const { bp, query } = setup([
            { entity_number: 1, name: 'express-transport-belt', position: { x: 0.5, y: 0.5 } },
        ])
        query('belt').upgrade_all('transport-belt')
        expect(byNumber(bp, 1).name).toBe('transport-belt')
        query('belt').upgrade_all('turbo-transport-belt')
        expect(byNumber(bp, 1).name).toBe('turbo-transport-belt')
    })

    it('sets the quality of every entity when given one', () => {
        const { bp, query } = setup([
            { entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 } },
            ...undergroundPair(2, 'underground-belt', 4, 'uncommon'),
        ])
        query('belt').upgrade_all('fast-transport-belt', { quality: 'rare' })
        expect(serialized(bp).map(e => [e.name, e.quality])).toEqual([
            ['fast-transport-belt', 'rare'],
            ['fast-underground-belt', 'rare'],
            ['fast-underground-belt', 'rare'],
        ])
    })

    it('refuses an unknown quality before changing anything', () => {
        const { bp, query } = setup([
            { entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 } },
        ])
        expect(() =>
            query('belt').upgrade_all('fast-transport-belt', { quality: 'mythic' })
        ).toThrow(InvalidQualityError)
        expect(byNumber(bp, 1).name).toBe('transport-belt')
    })

    it('throws UnknownPrototypeError when the query holds an entity with no tiers, and changes nothing', () => {
        const { bp } = setup([
            { entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 } },
            { entity_number: 2, name: 'wooden-chest', position: { x: 3.5, y: 0.5 } },
        ])
        const query = new EntityQuery(bp.entities.valuesArray().map(e => new ScriptEntity(e)))
        expect(() => query.upgrade_all('fast-transport-belt')).toThrow(UnknownPrototypeError)
        expect(byNumber(bp, 1).name).toBe('transport-belt')
    })
})

describe('ScriptEntity.upgrade', () => {
    it('changes the entity in place and keeps its quality', () => {
        const { bp, query } = setup([
            {
                entity_number: 1,
                name: 'transport-belt',
                position: { x: 0.5, y: 0.5 },
                quality: 'legendary',
            },
        ])
        query().first().upgrade('express-transport-belt')
        expect(byNumber(bp, 1)).toMatchObject({
            name: 'express-transport-belt',
            quality: 'legendary',
        })
    })

    it('throws IncompatibleUpgradeError for a target in another family', () => {
        const { bp, query } = setup([
            { entity_number: 1, name: 'transport-belt', position: { x: 0.5, y: 0.5 } },
        ])
        expect(() => query().first().upgrade('fast-splitter')).toThrow(IncompatibleUpgradeError)
        expect(() => query().first().upgrade('fast-splitter')).toThrow(
            'not in the same fast-replace group'
        )
        expect(byNumber(bp, 1).name).toBe('transport-belt')
    })
})

describe('upgrading underground pairs across tiers', () => {
    it('refuses to downgrade an express pair to yellow when the partner is out of reach', () => {
        // Express reaches 9 tiles, yellow 5: a 7-tile pair cannot be yellow.
        const { bp, query } = setup(undergroundPair(1, 'express-underground-belt', 7))
        expect(() => query('belt').upgrade_all('underground-belt')).toThrow(
            IncompatibleUpgradeError
        )
        expect(() => query('belt').upgrade_all('underground-belt')).toThrow(
            'its partner is 7 tiles away and underground-belt reaches 5'
        )
        expect(serialized(bp).map(e => e.name)).toEqual([
            'express-underground-belt',
            'express-underground-belt',
        ])
    })

    it('downgrades the pair when yellow reaches the partner', () => {
        const { bp, query } = setup(undergroundPair(1, 'express-underground-belt', 4))
        query('belt').upgrade_all('underground-belt')
        expect(serialized(bp).map(e => e.name)).toEqual(['underground-belt', 'underground-belt'])
    })

    it('puts back an earlier pair when a later one cannot be downgraded', () => {
        const { bp, query } = setup([
            ...undergroundPair(1, 'express-underground-belt', 4),
            ...undergroundPair(3, 'express-underground-belt', 7),
        ])
        expect(() => query('belt').upgrade_all('underground-belt')).toThrow(
            IncompatibleUpgradeError
        )
        expect(serialized(bp).map(e => e.name)).toEqual([
            'express-underground-belt',
            'express-underground-belt',
            'express-underground-belt',
            'express-underground-belt',
        ])
    })
})
