import type { FromWorker, ToWorker } from './protocol'

/** A way to talk to a worker: post a message, receive messages, and stop. */
export interface WorkerTransport {
    send(message: ToWorker): void
    onMessage(handler: (message: FromWorker) => void): void
    terminate(): void
}
