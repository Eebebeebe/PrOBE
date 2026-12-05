import { encode, type Book } from '@probe/editor/core'
import { describeProgram, runProgram } from './host'
import type { GuiSpec } from './gui-spec'
import type { Program } from './program'
import type { RunLimits, RunResult, Sandbox } from './sandbox'

/*
    A Sandbox that runs the host in the calling thread, with no worker, no
    isolation and no timeout. The browser has no worker transport yet (PLAN 4.4),
    so the page uses this for now. It runs the same host code the worker and the
    InlineTransport run, and the book crosses as its encoded string, as it does
    there. Do not use it for code that is not trusted.
*/
export class HostSandbox implements Sandbox {
    public async describe(program: Program, book?: Book): Promise<GuiSpec> {
        const bookString = book === undefined ? undefined : await encode(book)
        return describeProgram(program.code, bookString)
    }

    public async run(
        program: Program,
        args: Record<string, unknown>,
        book: Book | undefined,
        limits: RunLimits
    ): Promise<RunResult> {
        const bookString = book === undefined ? undefined : await encode(book)
        return runProgram(program.code, args, bookString, limits)
    }
}
