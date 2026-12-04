import { loadData } from '@probe/editor/core'
import { describeProgram, runProgram } from './host'
import { serializeError } from './errors'
import { PROTOCOL_VERSION, type FromWorker, type ToWorker } from './protocol'
import type { WorkerTransport } from './transport'

/**
 * Runs the protocol in this thread, with no isolation and no timeout. For tests
 * and for code paths where a worker cannot be started. The messages it sends
 * match the worker's, so a client cannot tell them apart.
 */
export class InlineTransport implements WorkerTransport {
    #handler: ((message: FromWorker) => void) | undefined

    public send(message: ToWorker): void {
        queueMicrotask(() => void this.answer(message))
    }

    public onMessage(handler: (message: FromWorker) => void): void {
        this.#handler = handler
    }

    public terminate(): void {
        this.#handler = undefined
    }

    private emit(message: FromWorker): void {
        this.#handler?.(message)
    }

    private async answer(message: ToWorker): Promise<void> {
        if (message.v !== PROTOCOL_VERSION) {
            this.emit({
                v: 1,
                type: 'init-error',
                error: { name: 'ProtocolError', message: 'unknown protocol version' },
            })
            return
        }
        if (message.type === 'init') {
            try {
                loadData(message.dataJson)
                this.emit({ v: 1, type: 'ready' })
            } catch (e) {
                this.emit({ v: 1, type: 'init-error', error: serializeError(e) })
            }
            return
        }
        try {
            if (message.type === 'describe') {
                const value = await describeProgram(message.code, message.book)
                this.emit({ v: 1, id: message.id, type: 'result', ok: true, value })
                return
            }
            const result = await runProgram(
                message.code,
                message.args,
                message.book,
                message.limits,
                {
                    onLog: text =>
                        this.emit({ v: 1, id: message.id, type: 'log', level: 'log', text }),
                }
            )
            this.emit({
                v: 1,
                id: message.id,
                type: 'result',
                ok: true,
                value: { blueprintString: result.blueprintString, stats: result.stats },
            })
        } catch (e) {
            this.emit({ v: 1, id: message.id, type: 'error', error: serializeError(e) })
        }
    }
}
