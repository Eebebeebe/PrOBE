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
