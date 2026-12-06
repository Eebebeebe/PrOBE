import * as fs from 'fs'
import * as path from 'path'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint, decode } from '../../packages/editor/src/core/index'
import { Engine } from '../../packages/engine/src/engine'
import { FactorioApi } from '../../packages/engine/src/factorio-api'
import type { Program } from '../../packages/engine/src/program'
import { InProcessSandbox, type RunLimits } from '../../packages/engine/src/sandbox'
import { loadTestData } from '../helpers/load-test-data'

/*
    The showcase program (tests/__fixtures__/programs/showcase-belt-copies.js), the one
    the README walks a user through, run on the basic-builder book. The file is the
    thing a user copies into the code drawer, so this test runs the same text.
*/

const SHOWCASE = path.resolve(process.cwd(), 'tests/__fixtures__/programs/showcase-belt-copies.js')
const BOOK = path.resolve(process.cwd(), 'tests/__fixtures__/books/basic-builder-program.txt')
const limits: RunLimits = { maxEntities: 10_000 }

beforeAll(() => {
    loadTestData()
})

describe('the showcase program', () => {
    it('asks for a belt tier and a recipe, and builds the copies it logs', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book = await engine.loadBook(fs.readFileSync(BOOK, 'utf-8').trim())
        const program: Program = {
            name: 'showcase',
            code: fs.readFileSync(SHOWCASE, 'utf-8'),
            version: 1,
        }

        const spec = await engine.describe(program, book)
        expect(Object.keys(spec).sort()).toEqual(['belt_type', 'recipe'])

        const args = { belt_type: 'fast-transport-belt', recipe: 'electronic-circuit' }
        const result = await engine.run(program, args, book, limits)

        const copies = new FactorioApi().machines_for_belt(
            args.belt_type,
            args.recipe,
            'assembling-machine-2'
        )
        expect(result.logs).toEqual([
            `pasting ${copies} copies, ${book.book.getBlueprint([0]).width} tiles apart`,
        ])

        const out = (await decode(result.blueprintString)) as Blueprint
        expect(out).toBeInstanceOf(Blueprint)
        const perBlock = book.book.getBlueprint([0]).entities.size
        expect(out.entities.size).toBe(copies * perBlock)

        // Each copy's assemblers carry the chosen recipe, and no yellow belt is left.
        const entities = [...out.entities.values()]
        const assemblers = entities.filter(e => e.name.startsWith('assembling-machine'))
        expect(assemblers.length).toBe(copies * 2)
        expect(assemblers.every(e => e.recipe === args.recipe)).toBe(true)
        expect(entities.some(e => e.name === 'transport-belt')).toBe(false)
    })
})
