import type { ParamValues } from './paramDialog'

/*
    The DOM-free parts of running a program (plan 4.7): what the dialog's answer
    becomes as run() arguments, and what a failed run shows in the result box.
    Kept apart from programController.ts so the vitest project can reach them.
*/

/**
 * The arguments for run(), from what the dialog resolved to. Null means the user
 * cancelled, which is answered as undefined so the caller stops before running.
 */
export function toRunArgs(values: ParamValues | null): ParamValues | undefined {
    return values === null ? undefined : { ...values }
}

/** The text a failed run puts in the result box: the error's message, or its text when it is not an Error. */
export function errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message
    return String(error)
}
