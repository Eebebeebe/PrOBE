import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import { Book } from '../../packages/editor/src/core/Book'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3a.6: an icon keeps its signal type and quality through a round trip.
    A legendary icon must not come back as a plain one.
*/

const icons = [
    { index: 1, signal: { type: 'item', name: 'iron-plate', quality: 'legendary' } },
    { index: 2, signal: { type: 'item', name: 'electric-mining-drill', quality: 'epic' } },
    { index: 3, signal: { type: 'virtual', name: 'signal-A' } },
]
beforeAll(() => {
    loadTestData()
})

const json = (v: unknown) => JSON.parse(JSON.stringify(v))

describe('icons keep their quality and type', () => {
    it('writes a blueprint icon back with its quality', () => {
        const bp = new Blueprint({ entities: [], icons } as never)
        expect(json(bp.serialize()).icons).toEqual(icons)
    })

    it('keeps the quality through a second round trip', () => {
        const once = new Blueprint({ entities: [], icons } as never).serialize()
        const twice = new Blueprint(json(once) as never).serialize()
        expect(json(twice).icons).toEqual(icons)
    })

    it('writes a book icon back with its quality', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [],
            active_index: 0,
            icons,
        } as never)
        expect(json(book.serialize()).icons).toEqual(icons)
    })
})
