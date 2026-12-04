import * as fs from 'fs'
import * as path from 'path'
import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint, decode, type Entity } from '../../packages/editor/src/core/index'
import { readProgram } from '../../packages/engine/src/code-store'
import { Engine } from '../../packages/engine/src/engine'
import { FactorioApi } from '../../packages/engine/src/factorio-api'
import { InProcessSandbox, type RunLimits } from '../../packages/engine/src/sandbox'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.5: the plan's example program, stored in and read from the book
    tests/__fixtures__/books/basic-builder-program.txt, run end to end through
    Engine. That file was generated once from basic-builder.txt: its one
    blueprint was relabelled basic_block (the example asks for that label),
    and the program was saved with Engine.saveProgram. The fixture is never
    written by the tests.
*/

const PROGRAM_BOOK = path.resolve(
    process.cwd(),
    'tests/__fixtures__/books/basic-builder-program.txt'
)
const PROGRAM_NAME = 'belt filler'
const BELT = 'fast-transport-belt'
const RECIPE = 'electronic-circuit'
const MACHINE = 'assembling-machine-2'
const limits: RunLimits = { maxEntities: 10_000 }

beforeAll(() => {
    loadTestData()
})

function bookText(): string {
    return fs.readFileSync(PROGRAM_BOOK, 'utf-8').trim()
}

/** The entity's footprint as [x0, y0, x1, y1]. */
function footprint(e: Entity): [number, number, number, number] {
    const x0 = e.position.x - e.size.x / 2
    const y0 = e.position.y - e.size.y / 2
    return [x0, y0, x0 + e.size.x, y0 + e.size.y]
}

/** Two footprints overlap when they share an area, not just an edge. */
function overlaps(
    a: [number, number, number, number],
    b: [number, number, number, number]
): boolean {
    return a[0] < b[2] - 1e-9 && b[0] < a[2] - 1e-9 && a[1] < b[3] - 1e-9 && b[1] < a[3] - 1e-9
}

describe('the plan example, stored in the fixture book', () => {
    it('loads the book with the basic_block blueprint and the stored program', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book = await engine.loadBook(bookText())
        expect(book.book.findByLabel('basic_block')).toEqual([0])
        expect(engine.listPrograms(book)).toEqual([PROGRAM_NAME])
        const stored = await readProgram(book.book, PROGRAM_NAME)
        expect(stored.status).toBe('in-sync')
        const spec = await engine.describe(stored.program, book)
        expect(Object.keys(spec).sort()).toEqual(['belt_type', 'recipe'])
    })

    it('runs end to end and meets the plan acceptance criteria', async () => {
        const engine = new Engine({ sandbox: new InProcessSandbox() })
        const book = await engine.loadBook(bookText())
        const program = (await readProgram(book.book, PROGRAM_NAME)).program
        const result = await engine.run(program, { belt_type: BELT, recipe: RECIPE }, book, limits)

        // The output decodes to a Blueprint.
        const out = (await decode(result.blueprintString)) as Blueprint
        expect(out).toBeInstanceOf(Blueprint)

        // Entities = copies x entities per block.
        const block = book.book.getBlueprint([0])
        const perBlock = block.entities.size
        const copies = new FactorioApi().machines_for_belt(BELT, RECIPE, MACHINE)
        expect(copies).toBeGreaterThan(0)
        expect(out.entities.size).toBe(copies * perBlock)
        expect(result.stats.entities).toBe(copies * perBlock)

        // Every assembler has the recipe; every belt has the chosen tier.
        const entities = out.entities.valuesArray()
        const assemblers = entities.filter(e => e.type === 'assembling-machine')
        expect(assemblers.length).toBe(
            copies *
                block.entities.valuesArray().filter(e => e.type === 'assembling-machine').length
        )
        expect(assemblers.every(e => e.recipe === RECIPE)).toBe(true)
        const belts = entities.filter(e => e.type === 'transport-belt')
        expect(belts.length).toBeGreaterThan(0)
        expect(belts.every(e => e.name === BELT)).toBe(true)

        // No two entities overlap.
        const boxes = entities.map(footprint)
        const clashes: string[] = []
        boxes.forEach((a, i) => {
            boxes.slice(i + 1).forEach((b, offset) => {
                if (overlaps(a, b)) clashes.push(`${i} and ${i + 1 + offset}`)
            })
        })
        expect(clashes).toEqual([])

        // Copy i sits at x = i * width: its entities are the block's, shifted by i * width.
        // Positions are compared relative to each blueprint's own top-left corner, because
        // the encoded string is re-centred on the origin.
        const { minX, minY, width } = block.getBounds()
        const outBounds = out.getBounds()
        const key = (name: string, x: number, y: number, recipe: string | undefined): string =>
            `${name}|${x.toFixed(3)}|${y.toFixed(3)}|${recipe ?? ''}`
        const expected: string[] = []
        for (let i = 0; i < copies; i++) {
            for (const e of block.entities.valuesArray()) {
                const name = e.type === 'transport-belt' ? BELT : e.name
                const recipe = e.type === 'assembling-machine' ? RECIPE : undefined
                expected.push(
                    key(name, e.position.x - minX + i * width, e.position.y - minY, recipe)
                )
            }
        }
        const actual = entities.map(e =>
            key(e.name, e.position.x - outBounds.minX, e.position.y - outBounds.minY, e.recipe)
        )
        expect([...actual].sort()).toEqual([...expected].sort())
    })
})
