import { describe, expect, it } from 'vite-plus/test'
import { Blueprint, Book, encode } from '@probe/editor'
import { BookSession } from './BookSession'

function namedBlueprint(label: string): Blueprint {
    return new Blueprint({ ...new Blueprint().serialize(), label } as never)
}

function bookOf(...labels: string[]): Book {
    return new Book({
        version: 0,
        item: 'blueprint-book',
        active_index: 0,
        blueprints: labels.map((label, index) => ({
            index,
            blueprint: namedBlueprint(label).serialize(),
        })),
    })
}

describe('BookSession', () => {
    it('leaves book undefined when a bare blueprint is loaded', () => {
        const session = new BookSession()
        const bp = namedBlueprint('solo')

        session.load(bp)

        expect(session.book).toBeUndefined()
        expect(session.blueprint).toBe(bp)
    })

    it('selects the given index when a book is loaded', () => {
        const session = new BookSession()
        const book = bookOf('first', 'second', 'third')

        session.load(book, 1)

        expect(session.book).toBe(book)
        expect(session.blueprint.name).toBe('second')
    })

    it('keeps the book when selectBlueprint changes the open blueprint', () => {
        const session = new BookSession()
        const book = bookOf('first', 'second')
        session.load(book, 0)

        const selected = session.selectBlueprint(1)

        expect(session.book).toBe(book)
        expect(session.blueprint).toBe(selected)
        expect(session.blueprint.name).toBe('second')
    })

    it('refuses selectBlueprint for a bare blueprint', () => {
        const session = new BookSession()
        session.load(namedBlueprint('solo'))

        expect(() => session.selectBlueprint(0)).toThrow('No book loaded')
    })

    it('encodes the book when one is loaded and the blueprint otherwise', async () => {
        const session = new BookSession()
        const book = bookOf('first', 'second')
        session.load(book, 0)

        expect(session.encodable).toBe(book)
        expect(await session.encodeCurrent()).toBe(await encode(book))

        const bp = namedBlueprint('solo')
        session.load(bp)

        expect(session.encodable).toBe(bp)
        expect(await session.encodeCurrent()).toBe(await encode(bp))
    })

    it('throws when the blueprint is read before anything is loaded', () => {
        expect(() => new BookSession().blueprint).toThrow('No blueprint loaded')
    })
})
