import type { FromWorker, ToWorker } from './protocol'
import { isFromWorker } from './protocol'
import type { WorkerTransport } from './transport'

/**
 * The part of a browser Worker that the transport uses. A structural type, so
 * this file needs no DOM lib and runs in Node tests with a fake worker.
 */
export interface WorkerLike {
    postMessage(message: unknown): void
    terminate(): void
    addEventListener(
        type: 'message' | 'error',
        listener: (event: { data?: unknown; message?: string }) => void
    ): void
}

/**
 * Runs the protocol over a browser Worker (plan 4.4). The page creates the Worker
 * from its own bundle, so Vite emits the worker as a module chunk. A message that
 * is not protocol v1 is dropped; a worker error becomes an init-error, which the
 * client treats as the worker failing.
 */
export class BrowserWorkerTransport implements WorkerTransport {
    readonly #worker: WorkerLike

    public constructor(worker: WorkerLike) {
        this.#worker = worker
    }

    public send(message: ToWorker): void {
        this.#worker.postMessage(message)
    }

    public onMessage(handler: (message: FromWorker) => void): void {
        this.#worker.addEventListener('message', event => {
            if (isFromWorker(event.data)) handler(event.data)
        })
        this.#worker.addEventListener('error', event =>
            handler({
                v: 1,
                type: 'init-error',
                error: { name: 'WorkerError', message: event.message ?? 'the worker failed' },
            })
        )
    }

    public terminate(): void {
        this.#worker.terminate()
    }
}
