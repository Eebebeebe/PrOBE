import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import { loadTestData } from '../helpers/load-test-data'

/*
    pasteSettings copies the recipe quality with the recipe, including when the
    target already has that recipe, which is the case a recipe-change guard
    could skip.
*/
describe('pasteSettings copies recipe quality', () => {
    beforeAll(loadTestData)

    const pair = (targetRaw: Record<string, unknown>) => {
        const bp = new Blueprint({
            entities: [
                {
                    entity_number: 1,
                    name: 'assembling-machine-2',
                    position: { x: 0.5, y: 0.5 },
                    recipe: 'iron-gear-wheel',
                    recipe_quality: 'rare',
                },
                {
                    entity_number: 2,
                    name: 'assembling-machine-2',
                    position: { x: 4.5, y: 0.5 },
                    ...targetRaw,
                },
            ] as never,
        })
        const [source, target] = [bp.entities.get(1), bp.entities.get(2)]
        if (!source || !target) throw new Error('entities missing')
        return { bp, source, target }
    }

    it('copies the recipe quality onto a target already making the same recipe', () => {
        const { bp, source, target } = pair({ recipe: 'iron-gear-wheel' })
        target.pasteSettings(source)
        expect(bp.serialize().entities?.[1]).toMatchObject({
            recipe: 'iron-gear-wheel',
            recipe_quality: 'rare',
        })
    })

    it('copies the recipe quality onto a target with no recipe', () => {
        const { bp, source, target } = pair({})
        target.pasteSettings(source)
        expect(bp.serialize().entities?.[1]).toMatchObject({
            recipe: 'iron-gear-wheel',
            recipe_quality: 'rare',
        })
    })
})
