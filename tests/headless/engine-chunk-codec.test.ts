import { describe, expect, it } from 'vite-plus/test'
import { utf8Length } from '../../packages/editor/src/core/index'
import { CodeIntegrityError } from '../../packages/engine/src/errors'
import {
    decodeProgram,
    encodeProgram,
    MAX_CHUNK_BYTES,
} from '../../packages/engine/src/chunk-codec'

/*
    Plan section 11: a program is split into combinator comments of at most 400
    bytes including the header, joined back by the header order. These tests
    pin the split, the join, and each way a stored program can go wrong.
*/

const roundTrip = (program: string) => decodeProgram(encodeProgram(program)).program

describe('encodeProgram', () => {
    it('keeps every chunk within 400 bytes, header included', () => {
        const program = 'x'.repeat(5000) + '\n' + 'y'.repeat(900)
        for (const chunk of encodeProgram(program)) {
            expect(utf8Length(chunk)).toBeLessThanOrEqual(MAX_CHUNK_BYTES)
        }
    })

    it('writes a header with the index and the count on every chunk', () => {
        const chunks = encodeProgram('a'.repeat(1000))
        expect(chunks.length).toBeGreaterThan(1)
        chunks.forEach((chunk, i) => {
            expect(chunk.startsWith(`//#probe ${i + 1}/${chunks.length}\n`)).toBe(true)
        })
    })

    it('prefers line ends when it can', () => {
        const program = Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n') + '\n'
        const chunks = encodeProgram(program)
        const body = (chunk: string) => chunk.slice(chunk.indexOf('\n') + 1)
        for (const chunk of chunks.slice(0, -1)) expect(body(chunk).endsWith('\n')).toBe(true)
    })

    it('never cuts a multi-byte character', () => {
        const program = 'ä'.repeat(400) + '😀'.repeat(200)
        for (const chunk of encodeProgram(program)) {
            expect(chunk.includes('�')).toBe(false)
        }
        expect(roundTrip(program)).toBe(program)
    })

    it('writes a non-empty chunk even for an empty program', () => {
        expect(encodeProgram('')).toEqual(['//#probe 1/1\n'])
    })
})

describe('decodeProgram', () => {
    it('rebuilds the program exactly, for plain and multi-byte text', () => {
        for (const program of ['print(1)\n', 'ä\nöü\n😀 line', 'z'.repeat(3000)]) {
            expect(roundTrip(program)).toBe(program)
        }
    })

    it('puts shuffled chunks back in header order', () => {
        const chunks = encodeProgram('a'.repeat(900) + '\n' + 'b'.repeat(900))
        const shuffled = [...chunks].reverse()
        expect(decodeProgram(shuffled).program).toBe('a'.repeat(900) + '\n' + 'b'.repeat(900))
    })

    it('throws CodeIntegrityError naming a missing chunk', () => {
        const chunks = encodeProgram('a'.repeat(1000))
        expect(() => decodeProgram(chunks.slice(1))).toThrow(CodeIntegrityError)
        expect(() => decodeProgram(chunks.slice(1))).toThrow('chunk 1/')
    })

    it('throws CodeIntegrityError naming a repeated chunk', () => {
        const chunks = encodeProgram('a'.repeat(1000))
        expect(() => decodeProgram([...chunks, chunks[0] ?? ''])).toThrow(CodeIntegrityError)
    })

    it('warns, and keeps the stored order, when no chunk has a header', () => {
        const result = decodeProgram(['first ', 'second'])
        expect(result.program).toBe('first second')
        expect(result.warnings.some(w => w.includes('no chunk has a header'))).toBe(true)
    })

    it('warns when a chunk is exactly 500 bytes', () => {
        const chunk = '//#probe 1/1\n' + 'a'.repeat(500 - 13)
        expect(utf8Length(chunk)).toBe(500)
        const result = decodeProgram([chunk])
        expect(result.warnings.some(w => w.includes('exactly 500 bytes'))).toBe(true)
    })

    it('warns when a chunk has a broken character', () => {
        const result = decodeProgram(['//#probe 1/1\nab�'])
        expect(result.warnings.some(w => w.includes('broken character'))).toBe(true)
    })
})
