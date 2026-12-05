import { Blueprint, decode, type Book } from '@probe/editor'
import { BookHandle, Engine, HostSandbox, type RunLimits } from '@probe/engine'
import type { GuiSpec } from '@probe/engine'
import type { ParamValues } from './paramDialog'
import type { BookSession } from './BookSession'
import { ProgramResultBox } from './programResultBox'
import { errorMessage, toRunArgs } from './programRun'

/*
    Runs a program stored in the loaded book (plan 4.7): reads it from the book's
    #code book, asks the user its gui() questions in the parameter dialog, runs it
    with the answers, and shows the blueprint string in the result box.

    The engine runs the host in this thread (HostSandbox), because the browser
    worker transport does not exist yet (PLAN 4.4). Nothing here uses innerHTML.
*/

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
    readonly #engine = new Engine({ sandbox: new HostSandbox() })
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
