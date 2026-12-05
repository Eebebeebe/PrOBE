import { beforeAll, describe, expect, it } from 'vite-plus/test'
import * as fs from 'fs'
import { Book } from '../../packages/editor/src/core/index'
import { DATA_JSON, loadTestData } from '../helpers/load-test-data'
import {
    BrowserWorkerTransport,
    type WorkerLike,
} from '../../packages/engine/src/browser-transport'
import { SandboxClient } from '../../packages/engine/src/sandbox-client'
import { createWorkerHandler } from '../../packages/engine/src/worker-host'
import type { Program } from '../../packages/engine/src/program'

/*
    Plan 4.4: the browser worker transport. A browser Worker cannot run under
    Node, so these tests use a fake one with the same postMessage, message and
    error events. Its outgoing messages go to the same createWorkerHandler the
    real sandbox.worker.ts runs, so the protocol is exercised end to end here,
    minus the thread. The timeout and the fresh worker are covered by the Node
    worker tests and by tests/program-sandbox.spec.ts in a real browser.
*/

type Listener = (event: { data?: unknown; message?: string }) => void

/** A stand-in for a browser Worker: records what the page posts and lets a test emit events. */
class FakeWorker implements WorkerLike {
    readonly posted: unknown[] = []
    terminated = false
    readonly #listeners: Record<'message' | 'error', Listener[]> = { message: [], error: [] }
    /** Called with each posted message, after the post. */
    onPost: (message: unknown) => void = () => undefined

    postMessage(message: unknown): void {
        this.posted.push(message)
        this.onPost(message)
    }

    terminate(): void {
        this.terminated = true
    }

    addEventListener(type: 'message' | 'error', listener: Listener): void {
        this.#listeners[type].push(listener)
    }

    emit(type: 'message' | 'error', event: { data?: unknown; message?: string }): void {
        for (const listener of this.#listeners[type]) listener(event)
    }
}

/** A fake worker whose outgoing replies come from the real worker protocol handler. */
function bridgedWorker(): FakeWorker {
    const worker = new FakeWorker()
    const handle = createWorkerHandler(reply => {
        setTimeout(() => worker.emit('message', { data: structuredClone(reply) }), 0)
    })
    worker.onPost = message => setTimeout(() => handle(structuredClone(message)), 0)
    return worker
}

const dataJson = fs.readFileSync(DATA_JSON, 'utf-8')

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
    name: 'example',
    version: 1,
    code: `
        function gui() {
            return { recipe: { type: 'assembly_machine_recipe' } }
        }
        function instance(args) {
            console.log('building for ' + args.recipe)
            const bb = factorio.get_blueprint('basic_block')
            const result = new Blueprint()
            result.paste(bb, 0, 0)
            return result
        }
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

describe('BrowserWorkerTransport, message shape', () => {
    it('posts each request to the worker unchanged', () => {
        const worker = new FakeWorker()
        const transport = new BrowserWorkerTransport(worker)
        const init = { v: 1 as const, type: 'init' as const, dataJson: '{}' }
        transport.send(init)
        expect(worker.posted).toEqual([init])
    })

    it('forwards well-formed worker messages and drops the rest', () => {
        const worker = new FakeWorker()
        const transport = new BrowserWorkerTransport(worker)
        const received: unknown[] = []
        transport.onMessage(message => received.push(message))

        worker.emit('message', { data: { v: 1, type: 'ready' } })
        worker.emit('message', { data: { v: 1, id: 3, type: 'log', level: 'log', text: 'hi' } })
        worker.emit('message', { data: { v: 2, type: 'ready' } })
        worker.emit('message', { data: { v: 1, id: 4, type: 'result', ok: false } })
        worker.emit('message', { data: 'not a message' })

        expect(received).toEqual([
            { v: 1, type: 'ready' },
            { v: 1, id: 3, type: 'log', level: 'log', text: 'hi' },
        ])
    })

    it('reports a worker error as an init-error with a message', () => {
        const worker = new FakeWorker()
        const transport = new BrowserWorkerTransport(worker)
        const received: unknown[] = []
        transport.onMessage(message => received.push(message))

        worker.emit('error', { message: 'Uncaught SyntaxError' })
        worker.emit('error', {})

        expect(received).toEqual([
            {
                v: 1,
                type: 'init-error',
                error: { name: 'WorkerError', message: 'Uncaught SyntaxError' },
            },
            {
                v: 1,
                type: 'init-error',
                error: { name: 'WorkerError', message: 'the worker failed' },
            },
        ])
    })

    it('terminates the worker when asked', () => {
        const worker = new FakeWorker()
        new BrowserWorkerTransport(worker).terminate()
        expect(worker.terminated).toBe(true)
    })
})

describe('BrowserWorkerTransport, through the worker protocol', () => {
    beforeAll(() => {
        loadTestData()
    })

    it('describes and runs a program, with logs before the result', async () => {
        const logged: string[] = []
        const client = new SandboxClient({
            createTransport: () => new BrowserWorkerTransport(bridgedWorker()),
            dataJson,
            onLog: text => logged.push(text),
        })
        try {
            const spec = await client.describe(example, book())
            expect(Object.keys(spec)).toEqual(['recipe'])

            const result = await client.run(example, { recipe: 'electronic-circuit' }, book(), {
                maxEntities: 1000,
            })
            expect(logged).toEqual(['building for electronic-circuit'])
            expect(result.logs).toEqual(['building for electronic-circuit'])
            expect(result.stats.entities).toBe(1)
            expect(result.blueprintString.length).toBeGreaterThan(0)
        } finally {
            client.dispose()
        }
    })

    it('keeps the error name and message across the protocol', async () => {
        const client = new SandboxClient({
            createTransport: () => new BrowserWorkerTransport(bridgedWorker()),
            dataJson,
        })
        try {
            const failure = await client.run(throwing, {}, undefined, { maxEntities: 1000 }).then(
                () => undefined,
                (error: Error) => error
            )
            expect(failure?.name).toBe('Error')
            expect(failure?.message).toBe('boom')
        } finally {
            client.dispose()
        }
    })

    it('answers with a fresh worker after dispose', async () => {
        const workers: FakeWorker[] = []
        const client = new SandboxClient({
            createTransport: () => {
                const worker = bridgedWorker()
                workers.push(worker)
                return new BrowserWorkerTransport(worker)
            },
            dataJson: () => Promise.resolve(dataJson),
        })
        try {
            await client.describe(example, book())
            client.dispose()
            expect(workers[0]?.terminated).toBe(true)
            await client.describe(example, book())
            expect(workers).toHaveLength(2)
        } finally {
            client.dispose()
        }
    })
})
