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

/** How a stored program was read: see StoredProgram in @probe/engine. */
export type ProgramStatus = 'in-sync' | 'edited-in-game' | 'from-world'

/**
 * The notice a program load adds to the code panel's status line: what its status
 * means, then any warnings. Plain text, shown with textContent.
 */
export function loadNotice(status: ProgramStatus, warnings: readonly string[]): string {
    const meaning: Record<ProgramStatus, string> = {
        'in-sync': 'Status: in sync with the backup in the book.',
        'edited-in-game': 'Status: edited in game, so the comments differ from the backup.',
        'from-world': 'Status: no backup in the book, read from the comments.',
    }
    const parts = [meaning[status]]
    if (warnings.length > 0) parts.push(`Warnings: ${warnings.join('; ')}.`)
    return parts.join(' ')
}

/** The text a failed run puts in the result box: the error's message, or its text when it is not an Error. */
export function errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message
    return String(error)
}
