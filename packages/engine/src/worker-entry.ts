import { parentPort } from 'worker_threads'
import { loadData } from '@probe/editor/core'
import { describeProgram, runProgram } from './host'
import { PROTOCOL_VERSION, type FromWorker, type ToWorker } from './protocol'
import { serializeError } from './errors'

/*
    The worker's side of protocol v1 (plan section 3). It runs in its own
    thread, so a program that loops forever can be stopped by the page without
    freezing it. Every reply carries the request's id.
*/

const port = parentPort
if (port === null) throw new Error('worker-entry must run in a worker thread')

const send = (message: FromWorker) => port.postMessage(message)

function protocolError(message: string): FromWorker {
    return { v: 1, type: 'init-error', error: { name: 'ProtocolError', message } }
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
