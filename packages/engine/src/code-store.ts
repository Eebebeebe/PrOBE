import { Blueprint, type Book, type BookEntryInfo, utf8Length } from '@probe/editor/core'
import { CodeIntegrityError, ScriptError } from './errors'
import { decodeProgram, encodeProgram } from './chunk-codec'
import type { Program } from './program'

/*
    Stores a program in a book (plan section 11). The book holds a nested book
    labelled #code. Each program is one blueprint in it, labelled with the
    program's name, and that blueprint is a row of constant combinators. Each
    combinator's player_description is one chunk. The first combinator's tags
    keep the whole program and its sha256, as a backup for when the comments
    are lost.
*/

export const CODE_BOOK_LABEL = '#code'
const CHUNK_ENTITY = 'constant-combinator'

/** What reading found: the program, whether the comments and the tags agree, and what to say about it. */
export interface StoredProgram {
    program: Program
    /** in-sync: the comments and the tags agree. edited-in-game: they differ, so the comments are used. from-world: no tags. */
    status: 'in-sync' | 'edited-in-game' | 'from-world'
    warnings: string[]
}

interface CombinatorTags {
    probe_v: 1
    code: string
    sha256: string
}

/** Writes `program` into the book's #code book, replacing a program with the same name. */
export async function writeProgram(book: Book, program: Program): Promise<void> {
    const chunks = encodeProgram(program.code)
    const sha256 = await sha256Hex(program.code)
    const tags: CombinatorTags = { probe_v: 1, code: program.code, sha256 }
    const bp = buildBlueprint(program.name, chunks, tags)

    const codePath = await ensureCodeBook(book)
    const existing = findProgramPath(book, program.name, codePath)
    if (existing !== undefined) book.setBlueprint(existing, bp)
    else book.addBlueprint(bp, { into: codePath })
}

/** Reads a program back from the book's #code book, checking it against its tags. */
export async function readProgram(book: Book, name: string): Promise<StoredProgram> {
    const codePath = findCodeBookPath(book)
    const path = codePath === undefined ? undefined : findProgramPath(book, name, codePath)
    if (path === undefined) throw new ScriptError(`no stored program named "${name}"`)

    const bp = book.getBlueprint(path)
    const combinators = bp.entities.valuesArray().filter(e => e.name === CHUNK_ENTITY)
    const chunks = combinators.map(e => playerDescription(e.serialize()))
    if (chunks.length === 0) throw new CodeIntegrityError(`the program "${name}" has no chunks`)

    const decoded = decodeProgram(chunks)
    const tags = readTags(combinators[0]?.serialize())
    if (tags === undefined) {
        return {
            program: { name, code: decoded.program, version: 1 },
            status: 'from-world',
            warnings: decoded.warnings,
        }
    }
    const sameAsBackup = (await sha256Hex(decoded.program)) === tags.sha256
    if (sameAsBackup) {
        return {
            program: { name, code: decoded.program, version: 1 },
            status: 'in-sync',
            warnings: decoded.warnings,
        }
    }
    return {
        program: { name, code: decoded.program, version: 1 },
        status: 'edited-in-game',
        warnings: [
            ...decoded.warnings,
            'the comments differ from the stored backup; the comments were used',
        ],
    }
}

function buildBlueprint(name: string, chunks: string[], tags: CombinatorTags): Blueprint {
    const entities = chunks.map((chunk, i) => ({
        entity_number: i + 1,
        name: CHUNK_ENTITY,
        position: { x: i + 0.5, y: 0.5 },
        player_description: chunk,
        ...(i === 0 ? { tags: { ...tags } } : {}),
    }))
    const bp = new Blueprint({ entities, label: name } as never)
    return bp
}

function playerDescription(raw: unknown): string {
    const text = (raw as { player_description?: unknown }).player_description
    return typeof text === 'string' ? text : ''
}

function readTags(raw: unknown): CombinatorTags | undefined {
    const tags = (raw as { tags?: Partial<CombinatorTags> } | undefined)?.tags
    if (tags === undefined || typeof tags.code !== 'string' || typeof tags.sha256 !== 'string') {
        return undefined
    }
    return { probe_v: 1, code: tags.code, sha256: tags.sha256 }
}

/** The #code book's path in the top-level book, if there is one. */
function findCodeBookPath(book: Book): number[] | undefined {
    const top = book
        .entries()
        .find((entry: BookEntryInfo) => entry.kind === 'book' && entry.label === CODE_BOOK_LABEL)
    return top?.path
}

/** The #code book's path, creating the book if the user's book has none. */
async function ensureCodeBook(book: Book): Promise<number[]> {
    const existing = findCodeBookPath(book)
    if (existing !== undefined) return existing
    return book.addBook(CODE_BOOK_LABEL)
}

/** The path of the program's blueprint inside #code, or undefined when it is not stored. */
function findProgramPath(
    book: Book,
    name: string,
    codePath: readonly number[]
): number[] | undefined {
    return book
        .entries()
        .flatMap(function walk(entry: BookEntryInfo): BookEntryInfo[] {
            return [entry, ...(entry.children ?? []).flatMap(walk)]
        })
        .find(
            entry =>
                entry.kind === 'blueprint' &&
                entry.label === name &&
                entry.path.length === codePath.length + 1 &&
                codePath.every((slot, i) => entry.path[i] === slot)
        )?.path
}

/** SHA-256 of the UTF-8 bytes of `text`, as lowercase hex. Uses WebCrypto, which browsers and Node both have. */
async function sha256Hex(text: string): Promise<string> {
    const subtle = (
        globalThis as unknown as {
            crypto: { subtle: { digest(alg: string, data: Uint8Array): Promise<ArrayBuffer> } }
        }
    ).crypto.subtle
    const digest = await subtle.digest('SHA-256', utf8Bytes(text))
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

/** UTF-8 bytes of a string, without TextEncoder (it is not in the engine's type libraries). */
function utf8Bytes(text: string): Uint8Array {
    const out = new Uint8Array(utf8Length(text))
    let at = 0
    for (const ch of text) {
        const cp = ch.codePointAt(0) ?? 0
        if (cp < 0x80) out[at++] = cp
        else if (cp < 0x800) {
            out[at++] = 0xc0 | (cp >> 6)
            out[at++] = 0x80 | (cp & 0x3f)
        } else if (cp < 0x10000) {
            out[at++] = 0xe0 | (cp >> 12)
            out[at++] = 0x80 | ((cp >> 6) & 0x3f)
            out[at++] = 0x80 | (cp & 0x3f)
        } else {
            out[at++] = 0xf0 | (cp >> 18)
            out[at++] = 0x80 | ((cp >> 12) & 0x3f)
            out[at++] = 0x80 | ((cp >> 6) & 0x3f)
            out[at++] = 0x80 | (cp & 0x3f)
        }
    }
    return out
}

/** The names of the programs stored in the book's #code book, in slot order. An absent #code book has none. */
export function listPrograms(book: Book): string[] {
    const code = book.entries().find(e => e.kind === 'book' && e.label === CODE_BOOK_LABEL)
    return (code?.children ?? []).flatMap(e =>
        e.kind === 'blueprint' && e.label !== undefined ? [e.label] : []
    )
}
