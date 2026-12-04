/**
 * Errors a script can see. Every one is a ScriptError, so the worker can send
 * it across as plain data (`{name, message, line?}`) and the page can show it.
 */
export class ScriptError extends Error {
    /** The line of the script that raised it, when the sandbox can tell. */
    public line?: number

    public constructor(message: string) {
        super(message)
        this.name = new.target.name
    }

    public toJSON(): { name: string; message: string; line?: number } {
        return this.line === undefined
            ? { name: this.name, message: this.message }
            : { name: this.name, message: this.message, line: this.line }
    }
}

export class BlueprintNotFoundError extends ScriptError {}
export class EmptyQueryError extends ScriptError {
    public constructor() {
        super('the query matched no entities')
    }
}
export class UnknownSelectorError extends ScriptError {}

/**
 * Turns any thrown value into the plain `{name, message}` the protocol carries.
 * Core errors are not ScriptErrors, but their names are already meaningful to a
 * script author (InvalidRecipeError, CollisionError), so they pass through.
 */
export function serializeError(e: unknown): { name: string; message: string; line?: number } {
    if (e instanceof ScriptError) return e.toJSON()
    if (e instanceof Error) return { name: e.name, message: e.message }
    return { name: 'Error', message: String(e) }
}

/** A name that is not a belt, machine or recipe in the loaded data, or the wrong kind of prototype. */
export class UnknownPrototypeError extends ScriptError {}

/** A GUI spec that does not describe its inputs, or a value that does not fit its declared type. */
export class GuiSpecError extends ScriptError {}

/** A program went past a limit the host set, such as the entity cap. */
export class LimitError extends ScriptError {}

/** The stored #code chunks do not add up to a program: a chunk is missing or repeated. */
export class CodeIntegrityError extends ScriptError {}

/** A program ran past the time the host allows. The worker is stopped and started again. */
export class TimeoutError extends ScriptError {}

/** The string decodes, but it holds one blueprint rather than a blueprint book. */
export class NotABookError extends ScriptError {}
