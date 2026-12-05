import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import { loadTestData } from '../helpers/load-test-data'

/*
    Fast-replacing a machine with the next tier keeps what the player had set
    on it. Its quality is one of those things: a rare assembler replaced by an
    assembler-2 stays rare, as the game's own fast replace does.
*/
describe('fastReplaceEntity keeps quality', () => {
    beforeAll(loadTestData)

    it('gives the replacement the quality of the entity it replaces', () => {
        const bp = new Blueprint({
            entities: [
                {
                    entity_number: 1,
                    name: 'assembling-machine-1',
                    position: { x: 0.5, y: 0.5 },
                    quality: 'rare',
                },
            ],
        })
        expect(bp.fastReplaceEntity('assembling-machine-2', 0, { x: 0.5, y: 0.5 })).toBe(true)
        const out = bp.serialize().entities ?? []
        expect(out).toHaveLength(1)
        expect(out[0].name).toBe('assembling-machine-2')
        expect(out[0].quality).toBe('rare')
    })

    it('leaves a normal entity without a quality field', () => {
        const bp = new Blueprint({
            entities: [
                { entity_number: 1, name: 'assembling-machine-1', position: { x: 0.5, y: 0.5 } },
            ],
        })
        expect(bp.fastReplaceEntity('assembling-machine-2', 0, { x: 0.5, y: 0.5 })).toBe(true)
        expect('quality' in (bp.serialize().entities?.[0] ?? {})).toBe(false)
    })
})
