import { encode, type Book } from '@probe/editor/core'
import { ScriptBlueprint } from './script-blueprint'
import { FactorioApi } from './factorio-api'
import { type GuiSpec, defaultParamTypes, validateSpec } from './gui-spec'
import { LimitError, ScriptError, serializeError } from './errors'
import type { Program } from './program'

export interface RunLimits {
    /** Most entities the result may hold. */
    maxEntities: number
}

export interface RunResult {
    blueprintString: string
    stats: { entities: number }
    logs: string[]
}

/** Runs programs. The worker sandbox (plan 3c.7) implements the same contract. */
export interface Sandbox {
    describe(program: Program, book?: Book): Promise<GuiSpec>
    run(
        program: Program,
        args: Record<string, unknown>,
        book: Book | undefined,
        limits: RunLimits
    ): Promise<RunResult>
}

interface Exports {
    gui: () => unknown
    instance: (args: Record<string, unknown>) => unknown
}

/**
 * Runs a program in this same JavaScript realm, through `new Function`. There
 * is no timeout and no isolation, so this is for tests and never for a user's
 * code in the browser.
 */
export class InProcessSandbox implements Sandbox {
    public describe(program: Program, book?: Book): Promise<GuiSpec> {
        return Promise.resolve().then(() => {
            const exports = load(program, book, []).exports
            return validateSpec(exports.gui(), defaultParamTypes())
        })
    }

    public run(
        program: Program,
        args: Record<string, unknown>,
        book: Book | undefined,
        limits: RunLimits
    ): Promise<RunResult> {
        return Promise.resolve().then(async () => {
            const logs: string[] = []
            const { exports } = load(program, book, logs)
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
            return {
                blueprintString: await result.to_string(),
                stats: { entities },
                logs,
            }
        })
    }
}

/** Compiles the program and returns its exports. A broken program raises a ScriptError. */
function load(program: Program, book: Book | undefined, logs: string[]): { exports: Exports } {
    const logger = { log: (...parts: unknown[]) => logs.push(parts.map(String).join(' ')) }
    let factory: (...args: unknown[]) => Exports
    try {
        // oxlint-disable-next-line typescript/no-implied-eval -- the in-process sandbox exists to compile a program; it is for tests only
        factory = new Function(
            'factorio',
            'Blueprint',
            'console',
            `${program.code}\nreturn { gui, instance };`
        ) as (...args: unknown[]) => Exports
    } catch (e) {
        throw new ScriptError(`the program does not compile: ${serializeError(e).message}`)
    }
    return { exports: factory(new FactorioApi(book), ScriptBlueprint, logger) }
}

export { encode }
