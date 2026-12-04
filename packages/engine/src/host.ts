import { Book, decode, type Blueprint } from '@probe/editor/core'
import { FactorioApi } from './factorio-api'
import { type GuiSpec, defaultParamTypes, validateSpec } from './gui-spec'
import { LimitError, ScriptError, serializeError } from './errors'
import { ScriptBlueprint } from './script-blueprint'
import type { RunLimits, RunResult } from './sandbox'

/*
    What runs a program, with no transport in it. The worker entry and the
    inline transport both call this, so the two behave the same. A book arrives
    as its encoded string, which is decoded here.
*/

interface Exports {
    gui: () => unknown
    instance: (args: Record<string, unknown>) => unknown
}

export interface HostOptions {
    /** Receives each line the program logs, as it happens. */
    onLog?: (text: string) => void
}

export async function describeProgram(code: string, bookString?: string): Promise<GuiSpec> {
    const exports = load(code, await openBook(bookString), () => undefined)
    return validateSpec(exports.gui(), defaultParamTypes())
}

export async function runProgram(
    code: string,
    args: Record<string, unknown>,
    bookString: string | undefined,
    limits: RunLimits,
    opts: HostOptions = {}
): Promise<RunResult> {
    const logs: string[] = []
    const log = (text: string) => {
        logs.push(text)
        opts.onLog?.(text)
    }
    const exports = load(code, await openBook(bookString), log)
    const result = exports.instance(args)
    if (!(result instanceof ScriptBlueprint)) {
        throw new ScriptError('instance() must return a Blueprint')
    }
    const entities = result.entity_count
    if (entities > limits.maxEntities) {
        throw new LimitError(
            `the result holds ${entities} entities, over the ${limits.maxEntities} limit`
        )
    }
    return { blueprintString: await result.to_string(), stats: { entities }, logs }
}

async function openBook(bookString: string | undefined): Promise<Book | undefined> {
    if (bookString === undefined) return undefined
    const decoded: Blueprint | Book = await decode(bookString)
    if (!(decoded instanceof Book)) throw new ScriptError('the program needs a blueprint book')
    return decoded
}

function load(code: string, book: Book | undefined, log: (text: string) => void): Exports {
    const logger = { log: (...parts: unknown[]) => log(parts.map(String).join(' ')) }
    let factory: (...args: unknown[]) => Exports
    try {
        // oxlint-disable-next-line typescript/no-implied-eval -- the host compiles the user's program; the worker is what contains it
        factory = new Function(
            'factorio',
            'Blueprint',
            'console',
            `${code}\nreturn { gui, instance };`
        ) as (...args: unknown[]) => Exports
    } catch (e) {
        throw new ScriptError(`the program does not compile: ${serializeError(e).message}`)
    }
    return factory(new FactorioApi(book), ScriptBlueprint, logger)
}
