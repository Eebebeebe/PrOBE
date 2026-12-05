import { Book, decode, encode } from '@probe/editor/core'
import { listPrograms, readProgram, writeProgram, type StoredProgram } from './code-store'
import { CodeIntegrityError, NotABookError } from './errors'
import type { GuiSpec } from './gui-spec'
import type { Program } from './program'
import type { RunLimits, RunResult, Sandbox } from './sandbox'

/** Receives the lines a program logged, once a run has finished. */
export interface EngineLogger {
    log(text: string): void
}

export interface EngineOptions {
    sandbox: Sandbox
    logger?: EngineLogger
}

/** A blueprint book the engine works on. Programs saved through the engine change this book in place. */
export class BookHandle {
    readonly #book: Book

    public constructor(book: Book) {
        this.#book = book
    }

    /** The book model. Read it, or pass it on; the engine changes it only through saveProgram. */
    public get book(): Book {
        return this.#book
    }

    /** The book as a blueprint book string, including any saved programs. */
    public toBookString(): Promise<string> {
        return encode(this.#book)
    }
}

/** The facade the website and the tests use: load a book, list and save its programs, describe and run them. */
export class Engine {
    readonly #sandbox: Sandbox
    readonly #logger: EngineLogger | undefined

    public constructor({ sandbox, logger }: EngineOptions) {
        this.#sandbox = sandbox
        this.#logger = logger
    }

    /** Parses a blueprint book string. A string that holds a single blueprint is rejected with NotABookError. */
    public async loadBook(text: string): Promise<BookHandle> {
        const decoded = await decode(text)
        if (!(decoded instanceof Book)) {
            throw new NotABookError('the string holds a single blueprint, not a blueprint book')
        }
        return new BookHandle(decoded)
    }

    /** The names of the programs stored in the book's #code book. */
    public listPrograms(book: BookHandle): string[] {
        return listPrograms(book.book)
    }

    /** The program stored under `name` in the book's #code book, checked against its backup. Throws when there is none. */
    public async readProgram(book: BookHandle, name: string): Promise<Program> {
        return (await readProgram(book.book, name)).program
    }

    /** The program under `name` with how it was read: its status and any warnings. Throws when there is none. */
    public async readStoredProgram(book: BookHandle, name: string): Promise<StoredProgram> {
        return readProgram(book.book, name)
    }

    /** The questions a program asks, as a GuiSpec. */
    public describe(program: Program, book?: BookHandle): Promise<GuiSpec> {
        return this.#sandbox.describe(program, book?.book)
    }

    /** Runs a program with its arguments and answers the blueprint string it built, with its stats and logs. */
    public async run(
        program: Program,
        args: Record<string, unknown>,
        book: BookHandle | undefined,
        limits: RunLimits
    ): Promise<RunResult> {
        const result = await this.#sandbox.run(program, args, book?.book, limits)
        for (const line of result.logs) this.#logger?.log(line)
        return result
    }

    /**
     * Stores the program in the book's #code book, replacing one with the same name. It reads the
     * program back and throws CodeIntegrityError unless the stored copy is in sync and byte-identical.
     */
    public async saveProgram(book: BookHandle, program: Program): Promise<void> {
        await writeProgram(book.book, program)
        const stored = await readProgram(book.book, program.name)
        if (stored.status !== 'in-sync' || stored.program.code !== program.code) {
            throw new CodeIntegrityError(
                `the program "${program.name}" did not read back in sync after saving`
            )
        }
    }
}
