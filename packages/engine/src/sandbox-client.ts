import { encode, type Book } from '@probe/editor/core'
import type { GuiSpec } from './gui-spec'
import { ScriptError, TimeoutError } from './errors'
import type { FromWorker, RunValue, SerialisedError, ToWorker } from './protocol'
import { PROTOCOL_VERSION } from './protocol'
import type { Program } from './program'
import type { RunLimits, RunResult, Sandbox } from './sandbox'
import type { WorkerTransport } from './transport'

export interface SandboxClientOptions {
    /** Starts a worker. Called again after a timeout, so each run that stalls gets a fresh one. */
    createTransport: () => WorkerTransport
    /**
     * The game data as the JSON text the worker parses once. A function is called
     * each time a worker starts, so the page can fetch the text lazily.
     */
    dataJson: string | (() => Promise<string>)
    /** How long one request may take before the worker is stopped. Default 10 s. */
    timeoutMs?: number
    /**
     * How long a worker may take to start, which includes parsing the game data.
     * Separate from timeoutMs, because a slow start is not a stalled program. Default 30 s.
     */
    startTimeoutMs?: number
    /** Receives each line a program logs, while it runs. */
    onLog?: (text: string) => void
}

/** A request body without its version and id, which the client adds. Distributes over the union. */
type RequestBody =
    Extract<ToWorker, { id: number }> extends infer T
        ? T extends { id: number }
            ? Omit<T, 'v' | 'id'>
            : never
        : never

interface Pending {
    resolve: (value: { value: unknown; logs: string[] }) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
    logs: string[]
}

/**
 * The page's side of protocol v1. It runs one request at a time, starts the
 * worker on first use, and stops and forgets a worker that times out, so the
 * next request starts a fresh one.
 */
export class SandboxClient implements Sandbox {
    readonly #options: SandboxClientOptions
    readonly #timeoutMs: number
    readonly #startTimeoutMs: number
    #transport: WorkerTransport | undefined
    #ready: Promise<void> | undefined
    #readyCallbacks: { resolve: () => void; reject: (e: Error) => void } | undefined
    #nextId = 1
    #queue: Promise<unknown> = Promise.resolve()
    readonly #pending = new Map<number, Pending>()

    public constructor(options: SandboxClientOptions) {
        this.#options = options
        this.#timeoutMs = options.timeoutMs ?? 10_000
        this.#startTimeoutMs = options.startTimeoutMs ?? 30_000
    }

    public describe(program: Program, book?: Book): Promise<GuiSpec> {
        return this.serialise(async () => {
            const { value } = await this.request(
                {
                    type: 'describe',
                    code: program.code,
                    ...(book === undefined ? {} : { book: await encode(book) }),
                },
                this.#timeoutMs
            )
            return value as GuiSpec
        })
    }

    public run(
        program: Program,
        args: Record<string, unknown>,
        book: Book | undefined,
        limits: RunLimits
    ): Promise<RunResult> {
        return this.serialise(async () => {
            const { value, logs } = await this.request(
                {
                    type: 'run',
                    code: program.code,
                    args,
                    limits,
                    ...(book === undefined ? {} : { book: await encode(book) }),
                },
                this.#timeoutMs
            )
            const run = value as RunValue
            return { blueprintString: run.blueprintString, stats: run.stats, logs }
        })
    }

    /** Stops the worker, if one is running. */
    public dispose(): void {
        this.#transport?.terminate()
        this.#transport = undefined
        this.#ready = undefined
    }

    /** Rejects every request waiting on the worker, and forgets them. */
    private failPending(error: Error): void {
        for (const pending of this.#pending.values()) {
            clearTimeout(pending.timer)
            pending.reject(error)
        }
        this.#pending.clear()
    }

    /** Runs one request after the ones before it, whatever they did. */
    private serialise<T>(task: () => Promise<T>): Promise<T> {
        const next = this.#queue.then(task, task)
        this.#queue = next.catch(() => undefined)
        return next
    }

    private async ensureWorker(): Promise<void> {
        if (this.#transport === undefined) {
            const { dataJson } = this.#options
            const text = typeof dataJson === 'string' ? dataJson : await dataJson()
            // Another request may have started a worker while the data loaded.
            if (this.#transport === undefined) {
                const transport = this.#options.createTransport()
                this.#transport = transport
                transport.onMessage(message => this.receive(transport, message))
                this.#ready = new Promise<void>((resolve, reject) => {
                    // A worker that never reports ready is stopped on the same clock as a
                    // stalled request, so a broken start cannot hang the caller forever.
                    const startTimer = setTimeout(() => {
                        if (this.#transport !== transport) return
                        reject(
                            new TimeoutError(
                                `the sandbox worker did not start within ${this.#startTimeoutMs} ms`
                            )
                        )
                        this.dispose()
                    }, this.#startTimeoutMs)
                    this.#readyCallbacks = {
                        resolve: () => {
                            clearTimeout(startTimer)
                            resolve()
                        },
                        reject: error => {
                            clearTimeout(startTimer)
                            reject(error)
                        },
                    }
                })
                transport.send({ v: PROTOCOL_VERSION, type: 'init', dataJson: text })
            }
        }
        await this.#ready
    }

    private async request(
        message: RequestBody,
        timeoutMs: number
    ): Promise<{ value: unknown; logs: string[] }> {
        await this.ensureWorker()
        const id = this.#nextId++
        const transport = this.#transport
        if (transport === undefined) throw new ScriptError('the worker stopped before the request')
        const answer = new Promise<{ value: unknown; logs: string[] }>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.#pending.delete(id)
                this.dispose()
                reject(new TimeoutError(`the program ran past ${timeoutMs} ms and was stopped`))
            }, timeoutMs)
            this.#pending.set(id, { resolve, reject, timer, logs: [] })
        })
        transport.send({ v: PROTOCOL_VERSION, id, ...message } as ToWorker)
        return answer
    }

    private receive(transport: WorkerTransport, message: FromWorker): void {
        if (transport !== this.#transport) return
        if (message.type === 'ready') {
            this.#readyCallbacks?.resolve()
            return
        }
        if (message.type === 'init-error') {
            // A worker error stops every request still waiting on this worker, not only the start.
            const error = remoteError(message.error)
            this.#readyCallbacks?.reject(error)
            this.failPending(error)
            this.dispose()
            return
        }
        const pending = this.#pending.get(message.id)
        if (pending === undefined) return
        if (message.type === 'log') {
            pending.logs.push(message.text)
            this.#options.onLog?.(message.text)
            return
        }
        clearTimeout(pending.timer)
        this.#pending.delete(message.id)
        if (message.type === 'error') {
            pending.reject(remoteError(message.error))
            return
        }
        pending.resolve({ value: message.value, logs: pending.logs })
    }
}

/** An error from the worker, with its name, message and line kept. */
function remoteError(serialised: SerialisedError): Error {
    const error = new ScriptError(serialised.message)
    error.name = serialised.name
    if (serialised.line !== undefined) error.line = serialised.line
    return error
}
