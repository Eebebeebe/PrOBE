import { createHash } from 'crypto'
import * as fs from 'fs'
import * as path from 'path'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Book, decode, encode } from '../../packages/editor/src/core/index'
import { readProgram, writeProgram } from '../../packages/engine/src/code-store'
import { loadTestData } from '../helpers/load-test-data'
import { sampleProgram } from '../helpers/code-store-sample'

/*
    Plan 3c.6: the game's answer, read from tools/oracle/fixtures/code-store-import.json,
    which tools/oracle/probe-code-store-import.mjs wrote by importing the book
    string through LuaItemStack.import_stack and exporting it with export_stack.
    The test rebuilds the same book in Node, checks it is the same bytes the
    probe saw, and runs the engine's own decoder on it.
*/

const FIXTURE = path.resolve(process.cwd(), 'tools/oracle/fixtures/code-store-import.json')
const PROGRAM_NAME = 'Track spur'

interface ImportFixture {
    factorioVersion: string
    verdict: string
    checks: Record<string, boolean>
    input: { bookBytes: number; bookSha256: string; programSha256: string }
    program: { bytes: number; sha256: string }
}

const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf-8')) as ImportFixture
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

beforeAll(() => {
    loadTestData()
})

describe('the game answer for the #code import (fixture)', () => {
    it('was recorded on Factorio 2.1.25 with the code unchanged', () => {
        expect(fixture.factorioVersion).toBe('2.1.25')
        expect(fixture.verdict).toBe('unchanged')
    })

    it('passed every check the probe makes', () => {
        const failed = Object.entries(fixture.checks)
            .filter(([, ok]) => ok !== true)
            .map(([name]) => name)
        expect(failed).toEqual([])
        expect(Object.keys(fixture.checks).length).toBeGreaterThanOrEqual(12)
    })
})

describe('writeProgram output against the game answer', () => {
    it('builds the same book string the probe imported, and the engine reads the code back', async () => {
        const book = new Book({
            item: 'blueprint-book',
            active_index: 0,
            blueprints: [
                {
                    index: 0,
                    blueprint: {
                        item: 'blueprint',
                        label: 'Spur',
                        entities: [
                            {
                                entity_number: 1,
                                name: 'wooden-chest',
                                position: { x: 0.5, y: 0.5 },
                            },
                        ],
                    },
                },
            ],
        } as never)
        const code = sampleProgram()
        await writeProgram(book, { name: PROGRAM_NAME, code, version: 1 })
        const text = (await encode(book)).trim()

        expect(text.length).toBeGreaterThan(0)
        expect(sha256(text)).toBe(fixture.input.bookSha256)
        expect(Buffer.byteLength(text, 'utf8')).toBe(fixture.input.bookBytes)

        const decoded = (await decode(text)) as Book
        const stored = await readProgram(decoded, PROGRAM_NAME)
        expect(stored.status).toBe('in-sync')
        expect(sha256(stored.program.code)).toBe(fixture.program.sha256)
        expect(stored.program.code).toBe(code)
        expect(sha256(code)).toBe(fixture.input.programSha256)
    })
})
