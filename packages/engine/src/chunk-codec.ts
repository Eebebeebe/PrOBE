import { utf8Length } from '@probe/editor/core'
import { CodeIntegrityError } from './errors'

/*
    Splits a program into the constant-combinator comments that store it, and
    joins them back (#code storage, plan section 11). Each chunk is at most
    400 UTF-8 bytes including its header, so an in-game edit has room before
    the game's 500-byte cut.
*/

/** The most bytes one chunk may take, header included. */
export const MAX_CHUNK_BYTES = 400

const HEADER = /^\/\/#probe (\d+)\/(\d+)\n/

export interface DecodedCode {
    program: string
    /** Things the reader noticed but could still work around. */
    warnings: string[]
}

const headerFor = (index: number, count: number): string => `//#probe ${index}/${count}\n`

/** Splits `program` into chunks, each with its header, every one within MAX_CHUNK_BYTES. */
export function encodeProgram(program: string): string[] {
    // The header's length depends on the chunk count, so settle on a count that fits.
    let count = 1
    for (;;) {
        const budget = MAX_CHUNK_BYTES - utf8Length(headerFor(count, count))
        const bodies = splitBody(program, budget)
        if (bodies.length === count) {
            return bodies.map((body, i) => headerFor(i + 1, count) + body)
        }
        count = bodies.length
    }
}

/**
 * Joins the chunks back into the program. Headers give the order. Without
 * them the order is the given one, and that is a guess, so it is a warning.
 * A missing or repeated chunk throws CodeIntegrityError.
 */
export function decodeProgram(chunks: readonly string[]): DecodedCode {
    const warnings: string[] = []
    const parsed = chunks.map((text, position) => {
        const match = HEADER.exec(text)
        if (match === null) return { position, index: undefined, count: undefined, body: text }
        return {
            position,
            index: Number(match[1]),
            count: Number(match[2]),
            body: text.slice(match[0].length),
        }
    })

    const headed = parsed.every(p => p.index !== undefined)
    if (!headed) {
        const anyHeaded = parsed.some(p => p.index !== undefined)
        warnings.push(
            anyHeaded
                ? 'some chunks have no header; the order is the stored order, which may be wrong'
                : 'no chunk has a header; the order is the stored order, which may be wrong'
        )
        return {
            program: parsed.map(p => p.body).join(''),
            warnings: withTruncation(chunks, warnings),
        }
    }

    const counts = new Set(parsed.map(p => p.count))
    if (counts.size > 1)
        throw new CodeIntegrityError('the chunks disagree about how many there are')
    const count = parsed[0]?.count ?? 0
    const seen = new Map<number, number>()
    for (const p of parsed) seen.set(p.index ?? 0, (seen.get(p.index ?? 0) ?? 0) + 1)
    for (let i = 1; i <= count; i++) {
        const n = seen.get(i) ?? 0
        if (n === 0) throw new CodeIntegrityError(`chunk ${i}/${count} is missing`)
        if (n > 1) throw new CodeIntegrityError(`chunk ${i}/${count} is repeated`)
    }
    const ordered = [...parsed].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    return {
        program: ordered.map(p => p.body).join(''),
        warnings: withTruncation(chunks, warnings),
    }
}

/** Cuts the program into bodies of at most `budget` bytes, at line ends where it can. */
function splitBody(program: string, budget: number): string[] {
    const bodies: string[] = []
    let current = ''
    for (const line of program.split(/(?<=\n)/)) {
        if (line === '') continue
        if (utf8Length(current + line) <= budget) {
            current += line
            continue
        }
        if (current !== '') bodies.push(current)
        current = ''
        for (const piece of splitByBytes(line, budget)) {
            if (utf8Length(current + piece) <= budget) {
                current += piece
            } else {
                bodies.push(current)
                current = piece
            }
        }
    }
    if (current !== '' || bodies.length === 0) bodies.push(current)
    return bodies
}

/** Cuts one long line into pieces of at most `budget` bytes, never inside a character. */
function splitByBytes(text: string, budget: number): string[] {
    const pieces: string[] = []
    let piece = ''
    for (const char of text) {
        if (utf8Length(piece + char) > budget) {
            pieces.push(piece)
            piece = ''
        }
        piece += char
    }
    if (piece !== '') pieces.push(piece)
    return pieces
}

/** Flags a chunk the game cut at 500 bytes: one that is exactly 500 bytes, or that ends mid-character. */
function withTruncation(chunks: readonly string[], warnings: string[]): string[] {
    const out = [...warnings]
    chunks.forEach((text, position) => {
        if (utf8Length(text) === 500) {
            out.push(`chunk ${position + 1} is exactly 500 bytes and may have been cut`)
        }
        if (text.includes('\uFFFD')) {
            out.push(`chunk ${position + 1} has a broken character and may have been cut`)
        }
    })
    return out
}
