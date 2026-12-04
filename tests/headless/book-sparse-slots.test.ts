import { describe, expect, it } from 'vite-plus/test'
import { Book } from '../../packages/editor/src/core/Book'

/*
    Plan 3a.2: a book's slots are its own numbers, so a sparse book comes back
    with the same indices, and active_index still names a slot. Entries are
    written without an `index` in one case, to show a missing index takes its
    array position, as the game reads it.
*/

const entry = (label: string, index?: number) => ({
    ...(index === undefined ? {} : { index }),
    blueprint: { item: 'blueprint', label, entities: [] },
})

describe('a sparse book keeps its slot indices', () => {
    it('writes back the same index for every entry, with gaps', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [entry('A', 0), entry('B', 5), entry('C', 9)],
            active_index: 5,
        } as never)

        const out = book.serialize()
        expect(out.blueprints?.map(e => e.index)).toEqual([0, 5, 9])
        expect(out.active_index).toBe(5)
    })

    it('finds a blueprint by its slot path, not its array position', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [entry('A', 0), entry('B', 5), entry('C', 9)],
            active_index: 0,
        } as never)

        expect(book.findByLabel('C')).toEqual([9])
        expect(book.getBlueprint([5]).label).toBe('B')
    })

    it('keeps a missing index at its array position', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [entry('A'), entry('B', 4)],
            active_index: 0,
        } as never)

        expect(book.serialize().blueprints?.map(e => e.index)).toEqual([0, 4])
    })
})
