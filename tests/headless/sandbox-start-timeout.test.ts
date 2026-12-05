import { describe, expect, it } from 'vite-plus/test'
import { SandboxClient } from '../../packages/engine/src/sandbox-client'
import { TimeoutError } from '../../packages/engine/src/errors'
import type { WorkerTransport } from '../../packages/engine/src/transport'
import type { Program } from '../../packages/engine/src/program'
import type { FromWorker, ToWorker } from '../../packages/engine/src/protocol'

/*
    A worker that never reports ready must not hang the caller. The startup wait
    runs on the same timeout as a stalled request: the worker is stopped, the
    request fails with TimeoutError, and the next request starts a fresh worker.
*/

/** A transport that accepts messages and never answers them. */
class SilentTransport implements WorkerTransport {
    terminated = false
    send(_message: ToWorker): void {
        void _message
    }
    onMessage(_handler: (message: FromWorker) => void): void {
        void _handler
    }
    terminate(): void {
        this.terminated = true
    }
}

const NEVER_RUN = { code: 'unused' } as unknown as Program

describe('the sandbox worker start is timed out', () => {
    it('rejects with TimeoutError and stops the silent worker', async () => {
        const workers: SilentTransport[] = []
        const client = new SandboxClient({
            createTransport: () => {
                const worker = new SilentTransport()
                workers.push(worker)
                return worker
            },
            dataJson: '{}',
            startTimeoutMs: 200,
        })
        const started = Date.now()
        const failure = await client.describe(NEVER_RUN).then(
            () => undefined,
            (error: unknown) => error
        )
        const elapsed = Date.now() - started

        expect(failure).toBeInstanceOf(TimeoutError)
        expect((failure as Error).message).toContain('did not start within 200 ms')
        expect(elapsed).toBeLessThan(200 + 500)
        expect(workers).toHaveLength(1)
        expect(workers[0]?.terminated).toBe(true)
        client.dispose()
    })

    it('the next request after a failed start gets a fresh worker', async () => {
        const workers: SilentTransport[] = []
        const client = new SandboxClient({
            createTransport: () => {
                const worker = new SilentTransport()
                workers.push(worker)
                return worker
            },
            dataJson: '{}',
            startTimeoutMs: 100,
        })
        await client.describe(NEVER_RUN).catch(() => undefined)
        await client.describe(NEVER_RUN).catch(() => undefined)
        expect(workers).toHaveLength(2)
        expect(workers[0]?.terminated).toBe(true)
        expect(workers[1]?.terminated).toBe(true)
        client.dispose()
    })
})
