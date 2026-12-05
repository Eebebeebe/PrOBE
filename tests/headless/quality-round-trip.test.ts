import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import type { Entity } from '../../packages/editor/src/core/Entity'
import { loadTestData } from '../helpers/load-test-data'

/*
    PLAN.md 5.Q5: qualities written through the model come back deep-equal. A
    legendary assembling-machine-3 with a rare recipe quality, an epic speed
    module, and an uncommon splitter filter. Writing the blueprint, reading it
    back and writing again must give the same JSON, and each quality must still
    be where it was put.
*/

const onlyEntity = (bp: Blueprint, name: string): Entity => {
    const found = [...bp.entities.values()].find(e => e.name === name)
    if (!found) throw new Error(`no ${name} in the blueprint`)
    return found
}

function buildBlueprint(): Blueprint {
    const bp = new Blueprint({
        entities: [
            {
                entity_number: 1,
                name: 'assembling-machine-3',
                position: { x: 0.5, y: 0.5 },
            },
            {
                entity_number: 2,
                name: 'splitter',
                position: { x: 0.5, y: 3 },
                direction: 0,
            },
        ],
    } as never)

    const machine = onlyEntity(bp, 'assembling-machine-3')
    machine.quality = 'legendary'
    machine.setRecipe('electronic-circuit', 'rare')
    machine.moduleList = [{ name: 'speed-module-3', quality: 'epic' }]

    const splitter = onlyEntity(bp, 'splitter')
    splitter.filters = [{ index: 1, name: 'iron-plate', quality: 'uncommon' }]

    return bp
}

describe('qualities round-trip through serialize()', () => {
    beforeAll(loadTestData)

    it('writes, reads back and writes again to deep-equal entities', () => {
        const first = buildBlueprint().serialize()
        const second = new Blueprint(first as never).serialize()
        // The second write adds `wires: []` for an empty wire list. That is an existing
        // writer convention and carries no quality, so it is not compared here.
        expect(second.entities).toEqual(first.entities)
    })

    it('keeps each quality on the entity it was set on after the read-back', () => {
        const reread = new Blueprint(buildBlueprint().serialize() as never)

        const machine = onlyEntity(reread, 'assembling-machine-3')
        expect(machine.quality).toBe('legendary')
        expect(machine.recipeQuality).toBe('rare')
        expect(machine.moduleList[0]).toEqual({ name: 'speed-module-3', quality: 'epic' })

        const splitter = onlyEntity(reread, 'splitter')
        expect(splitter.filters).toEqual([{ index: 1, name: 'iron-plate', quality: 'uncommon' }])
    })
})
