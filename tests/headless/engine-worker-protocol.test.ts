import { execFileSync } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint, Book, decode } from '../../packages/editor/src/core/index'
import { DATA_JSON, loadTestData } from '../helpers/load-test-data'
import { InlineTransport } from '../../packages/engine/src/inline-transport'
import { NodeWorkerTransport } from '../../packages/engine/src/node-transport'
import { SandboxClient } from '../../packages/engine/src/sandbox-client'
import { ScriptError, TimeoutError } from '../../packages/engine/src/errors'
import { isFromWorker } from '../../packages/engine/src/protocol'
import { WEB_GLOBALS } from '../../packages/engine/src/sandbox-globals'
import type { Program } from '../../packages/engine/src/program'

/*
    Plan 3c.7: the program runs in a worker thread with a timeout. These tests
    drive the same protocol through the Node worker (the real isolation) and the
    in-thread transport (no isolation, no timeout), and check they answer alike.
    The Node tests need the bundled worker in packages/engine/dist, which
    scripts/build-engine-worker.mjs writes; beforeAll builds it.
*/

const WORKER_FILE = path.resolve(process.cwd(), 'packages/engine/dist/worker-entry.mjs')

const machine = { entity_number: 1, name: 'assembling-machine-2', position: { x: 1.5, y: 1.5 } }

function book(): Book {
    return new Book({
        item: 'blueprint-book',
        active_index: 0,
        blueprints: [
            {
                index: 0,
                blueprint: { item: 'blueprint', label: 'basic_block', entities: [machine] },
            },
        ],
    } as never)
}

const example: Program = {
    name: 'belt filler',
    version: 1,
    code: `
        function gui() {
            return { recipe: { type: 'assembly_machine_recipe' } }
        }
        function instance(args) {
            console.log('building for ' + args.recipe)
            const bb = factorio.get_blueprint('basic_block')
            bb.filter_entity('assembly_machine').first().set_recipe(args.recipe)
            const n = factorio.machines_for_belt('transport-belt', args.recipe, 'assembling-machine-2')
            const result = new Blueprint()
            for (let i = 0; i < n; i++) result.paste(bb, i * bb.width, 0)
            return result
        }
    `,
}

const looping: Program = {
    name: 'loop',
    version: 1,
    code: `
        function gui() { return {} }
        function instance() { while (true) {} }
    `,
}

const throwing: Program = {
    name: 'thrower',
    version: 1,
    code: `
        function gui() { return {} }
        function instance() { throw new Error('boom') }
    `,
}

const probeGlobals: Program = {
    name: 'probe globals',
    version: 1,
    code: `
        function gui() { return {} }
        function instance() {
            console.log(typeof fetch)
            console.log(typeof XMLHttpRequest + ' ' + typeof WebSocket + ' ' + typeof indexedDB)
            return factorio.get_blueprint('basic_block')
        }
    `,
}

const limits = { maxEntities: 1000 }
const dataJson = fs.readFileSync(DATA_JSON, 'utf-8')

beforeAll(() => {
    loadTestData()
    execFileSync(process.execPath, ['scripts/build-engine-worker.mjs'], { stdio: 'pipe' })
}, 60_000)

describe('engine worker protocol, in the Node worker', () => {
    it('describes the example program', async () => {
        const client = new SandboxClient({
            createTransport: () => new NodeWorkerTransport(WORKER_FILE),
            dataJson,
        })
        try {
            const spec = await client.describe(example, book())
            expect(Object.keys(spec)).toEqual(['recipe'])
        } finally {
            client.dispose()
        }
    }, 30_000)

    it('runs the example, sends its log, and returns a blueprint string', async () => {
        const logged: string[] = []
        const client = new SandboxClient({
            createTransport: () => new NodeWorkerTransport(WORKER_FILE),
            dataJson,
            onLog: text => logged.push(text),
        })
        try {
            const result = await client.run(
                example,
                { recipe: 'electronic-circuit' },
                book(),
                limits
            )
            expect(result.logs).toEqual(['building for electronic-circuit'])
            expect(logged).toEqual(['building for electronic-circuit'])
            expect(result.stats.entities).toBe(10)
            const back = await decode(result.blueprintString)
            expect(back).toBeInstanceOf(Blueprint)
            expect((back as Blueprint).entities.size).toBe(10)
        } finally {
            client.dispose()
        }
    }, 30_000)

    it('removes web and network globals before the program runs', async () => {
        const logged: string[] = []
        const client = new SandboxClient({
            createTransport: () => new NodeWorkerTransport(WORKER_FILE),
            dataJson,
            onLog: text => logged.push(text),
        })
        try {
            const result = await client.run(probeGlobals, {}, book(), limits)
            expect(result.logs).toEqual(['undefined', 'undefined undefined undefined'])
            expect(logged).toEqual(['undefined', 'undefined undefined undefined'])
        } finally {
            client.dispose()
        }
    }, 30_000)

    it('reports a thrown error by name and message', async () => {
        const client = new SandboxClient({
            createTransport: () => new NodeWorkerTransport(WORKER_FILE),
            dataJson,
        })
        try {
            await expect(client.run(throwing, {}, undefined, limits)).rejects.toThrow('boom')
        } finally {
            client.dispose()
        }
    }, 30_000)

    it('stops a program that runs past the timeout, then runs the next one in a fresh worker', async () => {
        const client = new SandboxClient({
            createTransport: () => new NodeWorkerTransport(WORKER_FILE),
            dataJson,
            timeoutMs: 1000,
        })
        try {
            // Start the worker first: the timeout covers the request, not the worker's start-up.
            await client.describe(example, book())
            const started = Date.now()
            await expect(client.run(looping, {}, undefined, limits)).rejects.toBeInstanceOf(
                TimeoutError
            )
            expect(Date.now() - started).toBeLessThan(1500)

            const result = await client.run(
                example,
                { recipe: 'electronic-circuit' },
                book(),
                limits
            )
            expect(result.stats.entities).toBe(10)
        } finally {
            client.dispose()
        }
    }, 30_000)
})

describe('engine worker protocol, in the same thread', () => {
    const inline = () =>
        new SandboxClient({ createTransport: () => new InlineTransport(), dataJson })

    it('gives the same answer as the worker for the example', async () => {
        const client = inline()
        try {
            const result = await client.run(
                example,
                { recipe: 'electronic-circuit' },
                book(),
                limits
            )
            expect(result.logs).toEqual(['building for electronic-circuit'])
            expect(result.stats.entities).toBe(10)
        } finally {
            client.dispose()
        }
    })

    it('reports a thrown error as a ScriptError', async () => {
        const client = inline()
        try {
            const failure = client.run(throwing, {}, undefined, limits)
            await expect(failure).rejects.toBeInstanceOf(ScriptError)
            await expect(failure).rejects.toThrow('boom')
        } finally {
            client.dispose()
        }
    })
})

describe('engine worker: web globals and outgoing messages', () => {
    it('leaves no listed web or network global defined inside the Node worker', async () => {
        const client = new SandboxClient({
            createTransport: () => new NodeWorkerTransport(WORKER_FILE),
            dataJson,
        })
        const names = JSON.stringify(WEB_GLOBALS)
        const probe: Program = {
            name: 'probe',
            version: 1,
            code: `
                function gui() { return {} }
                function instance() {
                    const names = ${names}
                    console.log(JSON.stringify(names.filter(n => typeof globalThis[n] !== 'undefined')))
                    return new Blueprint()
                }
            `,
        }
        try {
            const result = await client.run(probe, {}, undefined, limits)
            expect(result.logs).toEqual(['[]'])
        } finally {
            client.dispose()
        }
    }, 30_000)

    it('accepts well-formed protocol v1 messages and rejects malformed ones', () => {
        expect(isFromWorker({ v: 1, type: 'ready' })).toBe(true)
        expect(isFromWorker({ v: 1, id: 3, type: 'log', level: 'log', text: 'hi' })).toBe(true)
        expect(
            isFromWorker({
                v: 1,
                id: 3,
                type: 'result',
                ok: true,
                value: { blueprintString: '0', stats: {} },
            })
        ).toBe(true)
        expect(
            isFromWorker({
                v: 1,
                id: 3,
                type: 'error',
                error: { name: 'ScriptError', message: 'x' },
            })
        ).toBe(true)

        expect(isFromWorker(null)).toBe(false)
        expect(isFromWorker({ v: 2, type: 'ready' })).toBe(false)
        expect(isFromWorker({ v: 1, type: 'unknown' })).toBe(false)
        expect(isFromWorker({ v: 1, type: 'log', level: 'log', text: 'no id' })).toBe(false)
        expect(isFromWorker({ v: 1, id: 1.5, type: 'log', level: 'log', text: 'x' })).toBe(false)
        expect(
            isFromWorker({ v: 1, id: 3, type: 'result', ok: true, value: 'not an object' })
        ).toBe(false)
        expect(isFromWorker({ v: 1, id: 3, type: 'error', error: { message: 'no name' } })).toBe(
            false
        )
    })
})
