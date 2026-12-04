import { describe, expect, it } from 'vite-plus/test'
import { Book } from '../../packages/editor/src/core/Book'

/*
    Plan 3a.3: active_index names a slot, not an array position. In a sparse
    book it must open the blueprint in that slot, not the one at that position,
    and it must not throw when the slot is empty.
*/

const entry = (label: string, index?: number) => ({
    ...(index === undefined ? {} : { index }),
    blueprint: { item: 'blueprint', label, entities: [] },
})

describe('active_index in a sparse book', () => {
    it('opens the blueprint in the named slot, not the one at that array position', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [entry('A', 0), entry('B', 5), entry('C', 9)],
            active_index: 9,
        } as never)

        expect(book.activeIndex).toBe(2)
        expect(book.selectBlueprint(book.activeIndex as number).label).toBe('C')
    })

    it('opens the right blueprint for a slot that is not the array position', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [entry('A', 0), entry('B', 5), entry('C', 9)],
            active_index: 5,
        } as never)

        expect(book.activeIndex).toBe(1)
        expect(book.selectBlueprint(1).label).toBe('B')
    })

    it('does not throw when the named slot is empty, and opens nothing', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [entry('A', 0), entry('C', 9)],
            active_index: 4,
        } as never)

        expect(book.activeIndex).toBeUndefined()
        expect(() => book.serialize()).not.toThrow()
    })

    it('resolves a nested book by its own slot', () => {
        const nested = {
            index: 7,
            blueprint_book: {
                item: 'blueprint-book',
                active_index: 3,
                blueprints: [entry('X', 1), entry('Y', 3)],
            },
        }
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [entry('A', 0), nested],
            active_index: 7,
        } as never)

        expect(book.activeIndex).toBe(2)
        expect(book.selectBlueprint(2).label).toBe('Y')
    })
})
