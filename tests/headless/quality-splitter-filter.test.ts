import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import type { Entity } from '../../packages/editor/src/core/Entity'
import { loadTestData } from '../helpers/load-test-data'

/*
    A splitter filter is `{ name, quality }` in Factorio 2.0. Dropping the
    quality on the way through turns "uncommon iron plate" into "any iron
    plate", which is a change of meaning, not a cosmetic loss (see IFilter).
*/
describe('splitter filter keeps its quality on serialize()', () => {
    beforeAll(loadTestData)

    const splitter = () =>
        new Blueprint({
            entities: [
                {
                    entity_number: 1,
                    name: 'splitter',
                    position: { x: 0.5, y: 0 },
                    direction: 0,
                },
            ],
        } as never)

    const onlyEntity = (bp: Blueprint): Entity => [...bp.entities.values()][0]

    it('writes the quality of a filter set through the model', () => {
        const bp = splitter()
        onlyEntity(bp).filters = [{ index: 1, name: 'iron-plate', quality: 'uncommon' }]
        const out = bp.serialize()
        expect(out.entities?.[0].filter).toEqual({ name: 'iron-plate', quality: 'uncommon' })
    })

    it('reads the quality back from the filter it wrote', () => {
        const bp = splitter()
        onlyEntity(bp).filters = [{ index: 1, name: 'iron-plate', quality: 'uncommon' }]
        expect(onlyEntity(bp).filters).toEqual([
            { index: 1, name: 'iron-plate', quality: 'uncommon' },
        ])
    })

    it('keeps a filter with no quality without inventing one', () => {
        const bp = splitter()
        onlyEntity(bp).filters = [{ index: 1, name: 'iron-plate' }]
        expect(bp.serialize().entities?.[0].filter).toEqual({ name: 'iron-plate' })
    })

    it('changes the quality when the same item is set again at another quality', () => {
        const bp = splitter()
        const e = onlyEntity(bp)
        e.filters = [{ index: 1, name: 'iron-plate', quality: 'uncommon' }]
        e.filters = [{ index: 1, name: 'iron-plate', quality: 'rare' }]
        expect(bp.serialize().entities?.[0].filter).toEqual({ name: 'iron-plate', quality: 'rare' })
    })
})
