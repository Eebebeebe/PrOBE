import type { GuiSpec } from './gui-spec'
import type { RunLimits } from './sandbox'

/*
    The messages between the page (or a test) and the worker, version 1 (plan
    section 3). Only JSON and strings cross the boundary: blueprints travel as
    encoded strings, and errors as {name, message, line?}.
*/

export const PROTOCOL_VERSION = 1 as const

export interface SerialisedError {
    name: string
    message: string
    line?: number
}

export type ToWorker =
    | { v: 1; type: 'init'; dataJson: string }
    | { v: 1; id: number; type: 'describe'; code: string; book?: string }
    | {
          v: 1
          id: number
          type: 'run'
          code: string
          args: Record<string, unknown>
          book?: string
          limits: RunLimits
      }

export type FromWorker =
    | { v: 1; type: 'ready' }
    | { v: 1; type: 'init-error'; error: SerialisedError }
    | { v: 1; id: number; type: 'log'; level: 'log'; text: string }
    | { v: 1; id: number; type: 'result'; ok: true; value: GuiSpec | RunValue }
    | { v: 1; id: number; type: 'error'; error: SerialisedError }

export interface RunValue {
    blueprintString: string
    stats: { entities: number }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null

const isSerialisedError = (value: unknown): value is SerialisedError =>
    isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.message === 'string' &&
    (value.line === undefined || typeof value.line === 'number')

/**
 * Whether a value is a well-formed message from the worker, version 1. The
 * worker checks each outgoing message with this before posting it. `result`
 * values are only checked to be objects: the host has already validated them.
 */
export function isFromWorker(value: unknown): value is FromWorker {
    if (!isRecord(value) || value.v !== PROTOCOL_VERSION) return false
    const hasId = Number.isInteger(value.id)
    switch (value.type) {
        case 'ready':
            return true
        case 'init-error':
            return isSerialisedError(value.error)
        case 'log':
            return hasId && value.level === 'log' && typeof value.text === 'string'
        case 'result':
            return hasId && value.ok === true && isRecord(value.value)
        case 'error':
            return hasId && isSerialisedError(value.error)
        default:
            return false
    }
}
