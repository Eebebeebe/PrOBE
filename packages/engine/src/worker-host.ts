import { loadData } from '@probe/editor/core'
import { describeProgram, runProgram } from './host'
import { serializeError } from './errors'
import { isFromWorker, PROTOCOL_VERSION, type FromWorker, type ToWorker } from './protocol'

/*
    The worker's side of protocol v1 (plan section 3), with no thread in it. The
    Node worker (worker-entry.ts) and the browser worker (website sandbox.worker.ts)
    both call createWorkerHandler with their own postMessage, so the two answer
    the same way. Every reply carries the request's id.
*/

function protocolError(message: string): FromWorker {
    return { v: 1, type: 'init-error', error: { name: 'ProtocolError', message } }
}

/**
 * Returns the function a worker calls with each message it receives. `post` sends
 * a message back to the page (or the test). Outgoing messages are checked with
 * isFromWorker first; a malformed one is replaced by a ProtocolError.
 */
export function createWorkerHandler(post: (message: unknown) => void): (raw: unknown) => void {
    const replyError = (original: unknown, error: { name: string; message: string }): void => {
        const id = (original as { id?: unknown } | null)?.id
        const reply: FromWorker = Number.isInteger(id)
            ? { v: 1, id: id as number, type: 'error', error }
            : { v: 1, type: 'init-error', error }
        post(reply)
    }

    const send = (message: FromWorker): void => {
        const checked: unknown = message
        if (isFromWorker(checked)) {
            try {
                post(checked)
                return
            } catch (e) {
                // Not cloneable (for example a function inside a result): report it, do not crash.
                replyError(checked, serializeError(e))
                return
            }
        }
        replyError(checked, {
            name: 'ProtocolError',
            message: 'the worker produced a malformed message',
        })
    }

    return (raw: unknown): void => {
        const message = raw as Partial<ToWorker> & { v?: unknown }
        if (message.v !== PROTOCOL_VERSION) {
            send(protocolError(`unknown protocol version ${String(message.v)}`))
            return
        }
        if (message.type === 'init') {
            const init = message as Extract<ToWorker, { type: 'init' }>
            try {
                loadData(init.dataJson)
                send({ v: 1, type: 'ready' })
            } catch (e) {
                send({ v: 1, type: 'init-error', error: serializeError(e) })
            }
            return
        }
        if (message.type === 'describe' || message.type === 'run') {
            const request = message as Extract<ToWorker, { type: 'describe' | 'run' }>
            const id = request.id
            const answer = async (): Promise<FromWorker> => {
                if (request.type === 'describe') {
                    const value = await describeProgram(request.code, request.book)
                    return { v: 1, id, type: 'result', ok: true, value }
                }
                const result = await runProgram(
                    request.code,
                    request.args,
                    request.book,
                    request.limits,
                    {
                        onLog: text => send({ v: 1, id, type: 'log', level: 'log', text }),
                    }
                )
                return {
                    v: 1,
                    id,
                    type: 'result',
                    ok: true,
                    value: { blueprintString: result.blueprintString, stats: result.stats },
                }
            }
            answer().then(
                reply => send(reply),
                e => send({ v: 1, id, type: 'error', error: serializeError(e) })
            )
            return
        }
        send(protocolError('unknown message type'))
    }
}
