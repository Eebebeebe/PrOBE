import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Book } from '../../packages/editor/src/core/index'
import { CodeIntegrityError, ScriptError } from '../../packages/engine/src/errors'
import { readProgram, writeProgram } from '../../packages/engine/src/code-store'
import type { Program } from '../../packages/engine/src/program'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan section 11: the program lives in the book's #code book as constant
    combinator comments, with a backup in the first combinator's tags. These
    tests write and read it, and check each way the stored copy can disagree.
*/

beforeAll(() => {
    loadTestData()
})

const chest = { entity_number: 1, name: 'wooden-chest', position: { x: 0.5, y: 0.5 } }

function userBook(): Book {
    return new Book({
        item: 'blueprint-book',
        active_index: 0,
        blueprints: [
            { index: 0, blueprint: { item: 'blueprint', label: 'mine', entities: [chest] } },
        ],
    } as never)
}

const program = (code: string, name = 'belt filler'): Program => ({ name, code, version: 1 })

/** The top-level book as written, and the entities of its #code book's first program. */
const codeEntities = (book: Book) => {
    const raw = book.serialize() as unknown as {
        blueprints: {
            blueprint_book?: {
                blueprints: { blueprint: { entities: Record<string, unknown>[] } }[]
            }
        }[]
    }
    const code = raw.blueprints.find(e => e.blueprint_book !== undefined)?.blueprint_book
    return { raw, code, entities: code?.blueprints[0]?.blueprint.entities ?? [] }
}

describe('writing and reading a program', () => {
    it('reads back exactly what was written, in sync', async () => {
        const book = userBook()
        const source = program('print("hi")\n' + 'x'.repeat(900) + '\n')
        await writeProgram(book, source)
        const stored = await readProgram(book, 'belt filler')
        expect(stored.program.code).toBe(source.code)
        expect(stored.status).toBe('in-sync')
        expect(stored.warnings).toEqual([])
    })

    it('keeps multi-byte text and long lines exactly', async () => {
        const book = userBook()
        const source = program('ä'.repeat(300) + '\n' + '😀'.repeat(150) + '\n' + 'z'.repeat(1500))
        await writeProgram(book, source)
        expect((await readProgram(book, 'belt filler')).program.code).toBe(source.code)
    })

    it('replaces a program with the same name rather than adding a second one', async () => {
        const book = userBook()
        await writeProgram(book, program('first'))
        await writeProgram(book, program('second'))
        expect((await readProgram(book, 'belt filler')).program.code).toBe('second')
        expect(codeEntities(book).code?.blueprints.length).toBe(1)
    })

    it('leaves the user blueprints outside #code unchanged', async () => {
        const book = userBook()
        const before = JSON.stringify(codeEntities(book).raw.blueprints[0])
        await writeProgram(book, program('x'))
        const after = JSON.stringify(codeEntities(book).raw.blueprints[0])
        expect(after).toBe(before)
    })

    it('throws ScriptError for a program that is not stored', async () => {
        await expect(readProgram(userBook(), 'nothing here')).rejects.toThrow(ScriptError)
    })
})

describe('a stored copy that no longer matches its backup', () => {
    it('reports from-world when the tags are gone', async () => {
        const book = userBook()
        await writeProgram(book, program('kept in comments'))
        const { raw, entities } = codeEntities(book)
        const [first] = entities
        if (first === undefined) throw new Error('no chunk')
        delete first.tags
        const altered = new Book(raw as never)
        const stored = await readProgram(altered, 'belt filler')
        expect(stored.status).toBe('from-world')
        expect(stored.program.code).toBe('kept in comments')
    })

    it('reports edited-in-game and uses the comments when they differ from the tags', async () => {
        const book = userBook()
        await writeProgram(book, program('original'))
        const { raw, entities } = codeEntities(book)
        const [first] = entities
        if (first === undefined) throw new Error('no chunk to edit')
        first.player_description = '//#probe 1/1\nedited'
        const altered = new Book(raw as never)
        const stored = await readProgram(altered, 'belt filler')
        expect(stored.status).toBe('edited-in-game')
        expect(stored.program.code).toBe('edited')
        expect(stored.warnings.some(w => w.includes('differ'))).toBe(true)
    })

    it('throws CodeIntegrityError when a chunk has gone missing', async () => {
        const book = userBook()
        await writeProgram(book, program('a'.repeat(1000)))
        const { raw, entities } = codeEntities(book)
        expect(entities.length).toBeGreaterThan(1)
        entities.splice(1, 1)
        const altered = new Book(raw as never)
        await expect(readProgram(altered, 'belt filler')).rejects.toThrow(CodeIntegrityError)
    })
})
