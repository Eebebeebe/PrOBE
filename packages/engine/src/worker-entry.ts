/*
    SECURITY NOTE. The Node worker thread is a TEST TRANSPORT, not a security
    boundary. The web and network globals are removed below (sandbox-globals.ts),
    and outgoing messages are checked against protocol v1, but a program can still
    reach Node built-ins through `process` (for example process.mainModule, fs or
    child_process), and the worker shares the Node process. Do not use it for
    untrusted books. The browser worker is the real boundary; it is covered by
    PLAN.md phase 4 (4.4), and nothing here should be read as isolation for it.
*/

import { parentPort } from 'worker_threads'
import { loadData } from '@probe/editor/core'
import { describeProgram, runProgram } from './host'
import { isFromWorker, PROTOCOL_VERSION, type FromWorker, type ToWorker } from './protocol'
import { serializeError } from './errors'
import { removeWebGlobals } from './sandbox-globals'

/*
    The worker's side of protocol v1 (plan section 3). It runs in its own
    thread, so a program that loops forever can be stopped by the page without
    freezing it. Every reply carries the request's id.
*/

// Runs before any user code can. Globals that could not be removed are listed in
// webGlobalsKept; the Node test transport accepts them, the browser worker must not.
export const webGlobalsKept = removeWebGlobals().kept

const port = parentPort
if (port === null) throw new Error('worker-entry must run in a worker thread')

function protocolError(message: string): FromWorker {
    return { v: 1, type: 'init-error', error: { name: 'ProtocolError', message } }
}

/** Posts a message only if it is well-formed protocol v1; otherwise posts a ProtocolError in its place. */
const send = (message: FromWorker): void => {
    const checked: unknown = message
    if (isFromWorker(checked)) {
        try {
            port.postMessage(checked)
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

/** Replies with an error that keeps the request's id when the failed message had one. */
const replyError = (original: unknown, error: { name: string; message: string }): void => {
    const id = (original as { id?: unknown } | null)?.id
    const reply: FromWorker = Number.isInteger(id)
        ? { v: 1, id: id as number, type: 'error', error }
        : { v: 1, type: 'init-error', error }
    port.postMessage(reply)
}

port.on('message', (raw: unknown) => {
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
})
