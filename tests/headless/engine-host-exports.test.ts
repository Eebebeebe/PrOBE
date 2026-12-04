import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { describeProgram, runProgram } from '../../packages/engine/src/host'
import { ScriptError } from '../../packages/engine/src/errors'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.4: the program's exports. describeProgram and runProgram are called
    directly, with no sandbox and no worker. A program that is missing an export,
    or that throws while it loads, must surface as a ScriptError.
*/

beforeAll(() => {
    loadTestData()
})

const limits = { maxEntities: 1000 }

describe('describeProgram exports', () => {
    it('gives an empty spec when the program has no gui()', async () => {
        await expect(
            describeProgram('function instance() { return new Blueprint() }')
        ).resolves.toEqual({})
    })

    it('reads the fields of a gui() that is present', async () => {
        const spec = await describeProgram(
            "function gui() { return { belt: { type: 'belt_type' } } }\nfunction instance() { return new Blueprint() }"
        )
        expect(Object.keys(spec)).toEqual(['belt'])
    })

    it('throws a ScriptError when the program throws at top level', async () => {
        const error = await describeProgram(
            "throw new Error('boom at load')\nfunction gui() { return {} }"
        ).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(ScriptError)
        expect((error as Error).message).toContain('boom at load')
    })

    it('throws a ScriptError when a top-level reference fails', async () => {
        const error = await describeProgram(
            'const x = missingName.field\nfunction gui() { return {} }'
        ).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(ScriptError)
    })
})

describe('runProgram exports', () => {
    it('names instance() in the error when the program has none', async () => {
        const error = await runProgram('function gui() { return {} }', {}, undefined, limits).catch(
            (e: unknown) => e
        )
        expect(error).toBeInstanceOf(ScriptError)
        expect((error as Error).message).toMatch(/instance/)
        expect((error as Error).message).toMatch(/run/)
    })

    it('throws a ScriptError when instance is not a function', async () => {
        const error = await runProgram('const instance = 5', {}, undefined, limits).catch(
            (e: unknown) => e
        )
        expect(error).toBeInstanceOf(ScriptError)
        expect((error as Error).message).toMatch(/instance/)
    })

    it('throws a ScriptError carrying the original message for a top-level throw', async () => {
        const error = await runProgram(
            "throw new Error('boom at load')\nfunction instance() { return new Blueprint() }",
            {},
            undefined,
            limits
        ).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(ScriptError)
        expect((error as Error).message).toContain('boom at load')
    })

    it('throws a ScriptError for a top-level ReferenceError', async () => {
        const error = await runProgram(
            'const x = missingName.field\nfunction instance() { return new Blueprint() }',
            {},
            undefined,
            limits
        ).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(ScriptError)
    })

    it('still runs a program that has both exports', async () => {
        const result = await runProgram(
            'function gui() { return {} }\nfunction instance() { return new Blueprint() }',
            {},
            undefined,
            limits
        )
        expect(result.blueprintString.length).toBeGreaterThan(0)
    })
})
