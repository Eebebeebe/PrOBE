import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import type { Entity } from '../../packages/editor/src/core/Entity'
import { loadTestData } from '../helpers/load-test-data'

/*
    A machine's ingredient requests (paste settings onto a requester chest) use its
    effective crafting speed, which now includes the machine's own quality multiplier
    from rates.ts. A normal machine keeps the quality-free numbers; a legendary one
    (2.5x) asks for 2.5 times as much. The arithmetic is 30 seconds of production per
    ingredient, floored, as in tests/paste-cross-type-settings.spec.ts.
*/

/** The requests a machine of this quality pastes onto a requester chest, by item name. */
function requestsAt(quality: string | undefined): Record<string, number | undefined> {
    const bp = new Blueprint({
        entities: [
            {
                entity_number: 1,
                name: 'assembling-machine-2',
                position: { x: 0.5, y: 0.5 },
                recipe: 'electronic-circuit',
                ...(quality === undefined ? {} : { quality }),
            } as never,
            { entity_number: 2, name: 'requester-chest', position: { x: 4.5, y: 0.5 } } as never,
        ],
    })
    const machine = bp.entities.get(1) as Entity
    const chest = bp.entities.get(2) as Entity
    chest.pasteSettings(machine)
    return Object.fromEntries((chest.filters ?? []).map(f => [f.name, f.count]))
}

describe('crafting speed at a quality', () => {
    beforeAll(loadTestData)

    it('keeps the quality-free requests for a normal machine', () => {
        // assembling-machine-2 is 0.75; electronic-circuit takes 0.5 s and 1 iron plate + 3 cables.
        expect(requestsAt(undefined)).toEqual({ 'iron-plate': 45, 'copper-cable': 135 })
        expect(requestsAt('normal')).toEqual({ 'iron-plate': 45, 'copper-cable': 135 })
    })

    it('scales the requests by the quality multiplier of a legendary machine (2.5x)', () => {
        // 0.75 × 2.5 = 1.875: 30 × 1 × 1.875 / 0.5 = 112.5 and 30 × 3 × 1.875 / 0.5 = 337.5, both floored.
        expect(requestsAt('legendary')).toEqual({ 'iron-plate': 112, 'copper-cable': 337 })
    })
})
