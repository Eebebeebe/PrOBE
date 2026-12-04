import { Worker } from 'worker_threads'
import type { WorkerTransport } from './transport'
import type { FromWorker, ToWorker } from './protocol'

/** Runs the worker in a Node worker thread, from a bundled worker file (see scripts/build-engine-worker.mjs). */
export class NodeWorkerTransport implements WorkerTransport {
    readonly #worker: Worker

    public constructor(workerFile: string) {
        this.#worker = new Worker(workerFile)
    }

    public send(message: ToWorker): void {
        this.#worker.postMessage(message)
    }

    public onMessage(handler: (message: FromWorker) => void): void {
        this.#worker.on('message', handler)
        this.#worker.on('error', (error: Error) =>
            handler({
                v: 1,
                type: 'init-error',
                error: { name: error.name, message: error.message },
            })
        )
    }

    public terminate(): void {
        void this.#worker.terminate()
    }
}
