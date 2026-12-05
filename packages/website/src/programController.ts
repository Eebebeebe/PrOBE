import { Blueprint, decode, type Book } from '@probe/editor'
import {
    BookHandle,
    BrowserWorkerTransport,
    Engine,
    SandboxClient,
    type RunLimits,
    type WorkerTransport,
} from '@probe/engine'
import type { GuiSpec } from '@probe/engine'
import type { ParamValues } from './paramDialog'
import type { BookSession } from './BookSession'
import { ProgramResultBox } from './programResultBox'
import { errorMessage, toRunArgs, type ProgramStatus } from './programRun'

/** A stored program's source with how it was read. */
export interface LoadedCode {
    code: string
    status: ProgramStatus
    warnings: string[]
}

/*
    Runs a program stored in the loaded book (plan 4.7): reads it from the book's
    #code book, asks the user its gui() questions in the parameter dialog, runs it
    with the answers, and shows the blueprint string in the result box.

    The program runs in a module worker (sandbox.worker.ts, PLAN 4.4) through the
    SandboxClient. A run that stalls past PROGRAM_TIMEOUT_MS is stopped by
    terminating its worker, and the next run starts a fresh one (PLAN 3c.7).
    Nothing here uses innerHTML.
*/

/** How long one program request may take before its worker is stopped (PLAN 3c.7). */
export const PROGRAM_TIMEOUT_MS = 10_000

/** Starts a sandbox worker. The URL form is what lets Vite bundle the worker (PLAN 4.4). */
function createSandboxTransport(): WorkerTransport {
    const worker = new Worker(new URL('./sandbox.worker.ts', import.meta.url), { type: 'module' })
    return new BrowserWorkerTransport(worker)
}

/** The game data text the worker parses. Fetched once; the browser cache serves the editor's own fetch. */
function loadDataJson(): Promise<string> {
    return fetch('/data/data.json').then(response => {
        if (!response.ok) throw new Error(`could not load the game data (${response.status})`)
        return response.text()
    })
}

export interface ProgramControllerOptions {
    session: BookSession
    /** Asks the user the questions in a GuiSpec. Resolves to the args on OK, or null on Cancel. */
    openDialog: (spec: GuiSpec) => Promise<ParamValues | null>
    /** Loads a blueprint string into the editor, as the import path does. */
    openInEditor: (text: string) => Promise<void>
    /** Called after a blueprint has been added to the loaded book. */
    onBookChanged: () => void
    limits: RunLimits
}

export class ProgramController {
    readonly #options: ProgramControllerOptions
    readonly #engine = new Engine({
        sandbox: new SandboxClient({
            createTransport: createSandboxTransport,
            dataJson: loadDataJson,
            timeoutMs: PROGRAM_TIMEOUT_MS,
        }),
    })
    readonly #box: ProgramResultBox

    public constructor(options: ProgramControllerOptions) {
        this.#options = options
        this.#box = new ProgramResultBox({
            openInEditor: text => this.#options.openInEditor(text),
            addToBook: text => this.addToBook(text),
            hasBook: () => this.#options.session.book !== undefined,
        })
    }

    /** The names of the programs in the loaded book. Empty when no book is loaded. */
    public listPrograms(): string[] {
        const book = this.#options.session.book
        return book === undefined ? [] : this.#engine.listPrograms(new BookHandle(book))
    }

    /**
     * Runs the named program: asks its questions, then runs it with the answers.
     * A cancelled dialog runs nothing. A failure, from the dialog or the run, is
     * shown in the result box and does not reject.
     */
    public async run(name: string): Promise<void> {
        try {
            const handle = new BookHandle(this.#requireBook())
            const program = await this.#engine.readProgram(handle, name)
            const spec = await this.#engine.describe(program, handle)
            const args = toRunArgs(await this.#options.openDialog(spec))
            if (args === undefined) return
            const result = await this.#engine.run(program, args, handle, this.#options.limits)
            this.#box.showResult(result.blueprintString, result.stats.entities)
        } catch (error) {
            this.#box.showError(errorMessage(error))
        }
    }

    /**
     * Stores `code` as the program `name` in the loaded book's #code book (PLAN 4.8), replacing one
     * with the same name. The engine reads it back and checks it is byte-identical before this resolves.
     */
    public async saveCode(name: string, code: string): Promise<void> {
        const handle = new BookHandle(this.#requireBook())
        await this.#engine.saveProgram(handle, { name, code, version: 1 })
        this.#options.onBookChanged()
    }

    /**
     * The source of the program `name` in the loaded book's #code book (PLAN 4.8), with the
     * status and warnings it was read with. Rejects when there is none.
     */
    public async loadCode(name: string): Promise<LoadedCode> {
        const handle = new BookHandle(this.#requireBook())
        const stored = await this.#engine.readStoredProgram(handle, name)
        return { code: stored.program.code, status: stored.status, warnings: stored.warnings }
    }

    /** Adds a blueprint string to the loaded book as a new blueprint. Rejects when no book is loaded. */
    public async addToBook(text: string): Promise<void> {
        const book: Book = this.#requireBook()
        const decoded = await decode(text)
        if (!(decoded instanceof Blueprint)) {
            throw new Error('the result is not a single blueprint')
        }
        book.addBlueprint(decoded)
        this.#options.onBookChanged()
    }

    #requireBook(): Book {
        const book = this.#options.session.book
        if (book === undefined) throw new Error('No book loaded')
        return book
    }
}
