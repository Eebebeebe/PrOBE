import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Book, Blueprint, decode } from '../../packages/editor/src/core/index'
import { InProcessSandbox } from '../../packages/engine/src/sandbox'
import { LimitError, ScriptError } from '../../packages/engine/src/errors'
import type { Program } from '../../packages/engine/src/program'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.4: a program runs against a book and gives back a string. The
    example is the user's program: each machine in the basic block gets the
    recipe, and enough copies of the block are pasted to fill a yellow belt.
*/

beforeAll(() => {
    loadTestData()
})

const machine = { entity_number: 1, name: 'assembling-machine-2', position: { x: 1.5, y: 1.5 } }

function book(): Book {
    return new Book({
        item: 'blueprint-book',
        active_index: 0,
        blueprints: [
            {
                index: 0,
                blueprint: { item: 'blueprint', label: 'basic_block', entities: [machine] },
            },
        ],
    } as never)
}

const example: Program = {
    name: 'belt filler',
    version: 1,
    code: `
        function gui() {
            return { recipe: { type: 'assembly_machine_recipe' } }
        }
        function instance(args) {
            const bb = factorio.get_blueprint('basic_block')
            bb.filter_entity('assembly_machine').first().set_recipe(args.recipe)
            const n = factorio.machines_for_belt('transport-belt', args.recipe, 'assembling-machine-2')
            const result = new Blueprint()
            for (let i = 0; i < n; i++) result.paste(bb, i * bb.width, 0)
            return result
        }
    `,
}

const limits = { maxEntities: 1000 }

describe('InProcessSandbox', () => {
    it('describes the example program as one recipe field', async () => {
        const spec = await new InProcessSandbox().describe(example, book())
        expect(Object.keys(spec)).toEqual(['recipe'])
    })

    it('fills a yellow belt: 10 copies of the block for electronic circuits', async () => {
        const result = await new InProcessSandbox().run(
            example,
            { recipe: 'electronic-circuit' },
            book(),
            limits
        )
        expect(result.stats.entities).toBe(10)
        const back = await decode(result.blueprintString)
        expect(back).toBeInstanceOf(Blueprint)
        expect((back as Blueprint).entities.size).toBe(10)
    })

    it('leaves the book alone when the program changes its copy', async () => {
        const b = book()
        await new InProcessSandbox().run(example, { recipe: 'electronic-circuit' }, b, limits)
        const block = b.getBlueprint([0])
        expect(block.entities.valuesArray().every(e => e.recipe === undefined)).toBe(true)
    })

    it('collects what the program logs', async () => {
        const logging: Program = {
            name: 'logs',
            version: 1,
            code: `
                function gui() { return {} }
                function instance() {
                    console.log('hello', 3)
                    return new Blueprint()
                }
            `,
        }
        const result = await new InProcessSandbox().run(logging, {}, book(), limits)
        expect(result.logs).toEqual(['hello 3'])
    })

    it('refuses a result over the entity limit with a LimitError', async () => {
        await expect(
            new InProcessSandbox().run(example, { recipe: 'electronic-circuit' }, book(), {
                maxEntities: 5,
            })
        ).rejects.toThrow(LimitError)
    })

    it('refuses an instance that does not return a blueprint', async () => {
        const bad: Program = {
            name: 'bad',
            version: 1,
            code: 'function gui() { return {} }\nfunction instance() { return 42 }',
        }
        await expect(new InProcessSandbox().run(bad, {}, book(), limits)).rejects.toThrow(
            ScriptError
        )
    })

    it('reports a program that does not compile as a ScriptError', async () => {
        const broken: Program = { name: 'broken', version: 1, code: 'function gui( {' }
        await expect(new InProcessSandbox().describe(broken, book())).rejects.toThrow(ScriptError)
    })
})
