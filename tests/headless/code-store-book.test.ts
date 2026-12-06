import * as fs from 'fs'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Book, encode } from '../../packages/editor/src/core/index'
import { readProgram, writeProgram } from '../../packages/engine/src/code-store'
import { loadTestData } from '../helpers/load-test-data'
import { sampleProgram } from '../helpers/code-store-sample'

/*
    Plan 3c.6 input: a book whose #code book holds the realistic sample program,
    written by writeProgram. Set CODE_STORE_BOOK_OUT to a path to write the book
    string there; tools/oracle/probe-code-store-import.mjs then feeds that string
    to the game. Without the variable the test only checks the Node round trip.
*/

beforeAll(() => {
    loadTestData()
})

const PROGRAM_NAME = 'Track spur'

function userBook(): Book {
    return new Book({
        item: 'blueprint-book',
        active_index: 0,
        blueprints: [
            {
                index: 0,
                blueprint: {
                    item: 'blueprint',
                    label: 'Spur',
                    entities: [
                        { entity_number: 1, name: 'wooden-chest', position: { x: 0.5, y: 0.5 } },
                    ],
                },
            },
        ],
    } as never)
}

describe('the code-store sample book', () => {
    it('is about 5 KB and holds the stress characters', () => {
        const code = sampleProgram()
        expect(Buffer.byteLength(code, 'utf8')).toBeGreaterThan(4500)
        expect(Buffer.byteLength(code, 'utf8')).toBeLessThan(6000)
        expect(code).toContain('\r\n')
        expect(code).toContain('\t')
        expect(code).toContain('ä')
        expect(code).toContain('🚉')
        expect(code).toContain('\\')
        expect(code.split('\n').some(line => Buffer.byteLength(line, 'utf8') > 400)).toBe(true)
    })

    it('writes a book whose program reads back exactly in Node', async () => {
        const book = userBook()
        await writeProgram(book, { name: PROGRAM_NAME, code: sampleProgram(), version: 1 })
        const stored = await readProgram(book, PROGRAM_NAME)
        expect(stored.status).toBe('in-sync')
        expect(stored.program.code).toBe(sampleProgram())

        const out = process.env.CODE_STORE_BOOK_OUT
        if (out !== undefined) {
            fs.writeFileSync(out, (await encode(book)).trim() + '\n')
        }
    })
})
