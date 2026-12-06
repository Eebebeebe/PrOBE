import { beforeAll, describe, expect, it, vi } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/index'
import { Engine } from '../../packages/engine/src/index'
import { InProcessSandbox } from '../../packages/engine/src/sandbox'
import type { Program } from '../../packages/engine/src/program'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.1: the engine must load and run without Pixi. pixi.js is replaced by
    a module whose factory throws, so any import path that reaches it (direct,
    transitive or through a cycle) fails this file. vi.mock is hoisted above the
    imports, so the engine modules below are evaluated under the throwing mock.
    Mutation check (by hand): an `import 'pixi.js'` added to
    packages/engine/src/index.ts makes this file fail with "the engine loaded pixi.js".
*/
vi.mock('pixi.js', () => {
    throw new Error('the engine loaded pixi.js')
})

describe('the engine without pixi.js', () => {
    beforeAll(() => {
        loadTestData()
    })

    it('loads, builds a Program and runs the sandbox for a trivial program', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const program: Program = {
            name: 'trivial',
            version: 1,
            code: `
                function gui() { return {} }
                function instance() { return new Blueprint() }
            `,
        }
        const result = await engine.run(program, {}, undefined, { maxEntities: 10 })
        expect(result.stats.entities).toBe(0)
        expect(result.blueprintString.length).toBeGreaterThan(0)
        expect(new Blueprint()).toBeInstanceOf(Blueprint)
    })
})
