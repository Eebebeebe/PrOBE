import { execFileSync } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint, Book, decode, encode } from '../../packages/editor/src/core/index'
import { readProgram } from '../../packages/engine/src/code-store'
import { Engine, type BookHandle } from '../../packages/engine/src/index'
import { LimitError, NotABookError } from '../../packages/engine/src/errors'
import { NodeWorkerTransport } from '../../packages/engine/src/node-transport'
import { SandboxClient } from '../../packages/engine/src/sandbox-client'
import { InProcessSandbox, type RunLimits, type Sandbox } from '../../packages/engine/src/sandbox'
import type { Program } from '../../packages/engine/src/program'
import { DATA_JSON, loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c: the Engine facade over a sandbox. Most tests use the in-process
    sandbox (tests only); one drives the real Node worker through SandboxClient.
    The fixture book is read, never written: each test loads its own copy from
    the string, and saves only change that copy in memory.
*/

const BOOK_FILE = path.resolve(process.cwd(), 'tests/__fixtures__/books/basic-builder.txt')
const WORKER_FILE = path.resolve(process.cwd(), 'packages/engine/dist/worker-entry.mjs')
const limits: RunLimits = { maxEntities: 1000 }

beforeAll(() => {
    loadTestData()
    if (!fs.existsSync(WORKER_FILE)) {
        execFileSync(process.execPath, ['scripts/build-engine-worker.mjs'], { stdio: 'pipe' })
    }
}, 60_000)

/** A fresh copy of the fixture, read from disk each time. The file itself is never written. */
function fixtureText(): string {
    return fs.readFileSync(BOOK_FILE, 'utf-8').trim()
}

/** Entity count of the fixture's own blueprint, so runs can be checked against it. */
async function baseEntityCount(): Promise<number> {
    const book = (await decode(fixtureText())) as Book
    return book.getBlueprint([0]).entities.size
}

/** Pastes two copies of the fixture's blueprint side by side, and logs once. */
const twoCopies = (name: string): Program => ({
    name,
    version: 1,
    code: `
        function gui() { return {} }
        function instance() {
            console.log('building two copies')
            const bb = factorio.get_blueprint('Basic builder')
            const result = new Blueprint()
            result.paste(bb, 0, 0)
            result.paste(bb, bb.width, 0)
            return result
        }
    `,
})

const recipeProgram: Program = {
    name: 'recipe picker',
    version: 1,
    code: `
        function gui() {
            return { recipe: { type: 'assembly_machine_recipe' } }
        }
        function instance() { return new Blueprint() }
    `,
}

describe('Engine.loadBook', () => {
    it('loads the fixture as a book with its one blueprint and no programs', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book = await engine.loadBook(fixtureText())
        expect(book.book).toBeInstanceOf(Book)
        expect(book.book.entries().map(e => e.label)).toEqual(['Basic builder'])
        expect(engine.listPrograms(book)).toEqual([])
    })

    it('rejects a string that holds a single blueprint, not a book', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const single = await encode(new Blueprint())
        await expect(engine.loadBook(single)).rejects.toThrow(NotABookError)
        await expect(engine.loadBook(single)).rejects.toThrow(/not a blueprint book/)
    })
})

describe('Engine.saveProgram and listPrograms', () => {
    it('saves a program that reads back in sync and byte-identical, and lists it', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book: BookHandle = await engine.loadBook(fixtureText())
        const source: Program = {
            name: 'belt filler',
            version: 1,
            code: `// ä and 😀 kept\n` + 'x'.repeat(900) + '\n',
        }
        await engine.saveProgram(book, source)
        expect(engine.listPrograms(book)).toEqual(['belt filler'])
        const stored = await readProgram(book.book, 'belt filler')
        expect(stored.status).toBe('in-sync')
        expect(stored.program.code).toBe(source.code)
    })

    it('keeps saved programs through a book string round trip', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book = await engine.loadBook(fixtureText())
        const source: Program = { name: 'kept', version: 1, code: 'function gui() { return {} }\n' }
        await engine.saveProgram(book, source)
        const reloaded = await engine.loadBook(await book.toBookString())
        expect(engine.listPrograms(reloaded)).toEqual(['kept'])
        expect((await readProgram(reloaded.book, 'kept')).program.code).toBe(source.code)
    })

    it('replaces a program saved again under the same name', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book = await engine.loadBook(fixtureText())
        await engine.saveProgram(book, { name: 'same', version: 1, code: 'first\n' })
        await engine.saveProgram(book, { name: 'same', version: 1, code: 'second\n' })
        expect(engine.listPrograms(book)).toEqual(['same'])
        expect((await readProgram(book.book, 'same')).program.code).toBe('second\n')
    })
})

describe('Engine.describe', () => {
    it('delegates to the sandbox with the program and the book', async () => {
        const inner = new InProcessSandbox()
        const seen: unknown[] = []
        const spy: Sandbox = {
            describe: (program, book) => {
                seen.push(program, book)
                return inner.describe(program, book)
            },
            run: (...args) => inner.run(...args),
        }
        const engine = new Engine({ sandbox: spy })
        const book = await engine.loadBook(fixtureText())
        const spec = await engine.describe(recipeProgram, book)
        expect(Object.keys(spec)).toEqual(['recipe'])
        expect(seen[0]).toBe(recipeProgram)
        expect(seen[1]).toBe(book.book)
    })
})

describe('Engine.run over the in-process sandbox', () => {
    it('returns a blueprint string that decodes to a Blueprint, with stats and logs', async () => {
        const logged: string[] = []
        const engine = new Engine({
            sandbox: new InProcessSandbox(),
            logger: { log: text => logged.push(text) },
        })
        const book = await engine.loadBook(fixtureText())
        const base = await baseEntityCount()
        const result = await engine.run(twoCopies('two'), {}, book, limits)
        expect(result.stats.entities).toBe(2 * base)
        expect(result.logs).toEqual(['building two copies'])
        expect(logged).toEqual(['building two copies'])
        const back = await decode(result.blueprintString)
        expect(back).toBeInstanceOf(Blueprint)
        expect((back as Blueprint).entities.size).toBe(2 * base)
    })

    it('refuses a result over the entity limit', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book = await engine.loadBook(fixtureText())
        await expect(engine.run(twoCopies('two'), {}, book, { maxEntities: 1 })).rejects.toThrow(
            LimitError
        )
    })
})

describe('Engine.run over SandboxClient with the Node worker', () => {
    it('runs the program in a worker thread and returns the same blueprint', async () => {
        const client = new SandboxClient({
            createTransport: () => new NodeWorkerTransport(WORKER_FILE),
            dataJson: fs.readFileSync(DATA_JSON, 'utf-8'),
        })
        try {
            const engine = new Engine({ sandbox: client })
            const book = await engine.loadBook(fixtureText())
            const base = await baseEntityCount()
            const result = await engine.run(twoCopies('two'), {}, book, limits)
            expect(result.logs).toEqual(['building two copies'])
            expect(result.stats.entities).toBe(2 * base)
            const back = await decode(result.blueprintString)
            expect(back).toBeInstanceOf(Blueprint)
            expect((back as Blueprint).entities.size).toBe(2 * base)
        } finally {
            client.dispose()
        }
    }, 30_000)
})
