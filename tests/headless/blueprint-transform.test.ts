import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { readFileSync } from 'fs'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import { Book } from '../../packages/editor/src/core/Book'
import { decode } from '../../packages/editor/src/core/bpString'
import { IllegalFlipError } from '../../packages/editor/src/core/errors'
import { flipBlueprint, rotateBlueprint } from '../../packages/editor/src/core/transform'
import { loadTestData } from '../helpers/load-test-data'

/*
    Rotated and mirrored copies of a whole blueprint (core/transform.ts).
    Directions are 16ths: north 0, east 4, south 8, west 12.
*/
const one = (raw: Record<string, unknown>) =>
    new Blueprint({
        entities: [{ entity_number: 1, position: { x: 0.5, y: 0.5 }, ...raw } as never],
    })
const first = (bp: Blueprint) =>
    ({ ...(bp.serialize().entities ?? [])[0] }) as Record<string, unknown>

async function basicBuilder(): Promise<Blueprint> {
    const book = await decode(
        readFileSync('tests/__fixtures__/books/basic-builder.txt', 'utf8').trim()
    )
    if (!(book instanceof Book)) throw new Error('expected the basic-builder book')
    return book.selectBlueprint(0)
}

describe('rotateBlueprint', () => {
    beforeAll(loadTestData)

    it('turns a rotatable machine clockwise', () => {
        // A fluid recipe makes an assembler rotatable.
        const am = one({ name: 'assembling-machine-2', recipe: 'electric-engine-unit' })
        expect(first(rotateBlueprint(am, 1)).direction).toBe(4)
        expect(first(rotateBlueprint(am, -1)).direction).toBe(12)
    })

    it('comes back to the original after four turns, and leaves the original alone', async () => {
        const bp = await basicBuilder()
        const before = JSON.stringify(bp.serialize())
        let turned = bp
        for (let i = 0; i < 4; i++) turned = rotateBlueprint(turned, 1)
        expect(JSON.stringify(turned.serialize())).toBe(before)
        expect(JSON.stringify(bp.serialize())).toBe(before)
    })

    it('keeps every wire', async () => {
        const bp = await basicBuilder()
        const wires = bp.serialize().wires
        expect(rotateBlueprint(bp, 1).serialize().wires).toEqual(wires)
    })

    it('turns tiles with the rest', () => {
        const bp = new Blueprint({
            entities: [],
            tiles: [
                { name: 'stone-path', position: { x: 0, y: 0 } },
                { name: 'concrete', position: { x: 1, y: 0 } },
            ],
        })
        const out = rotateBlueprint(bp, 1).serialize().tiles ?? []
        const at = (n: string) => out.find(t => t.name === n)?.position
        // Side by side becomes one above the other: concrete ends up below.
        expect(at('concrete')?.x).toBe(at('stone-path')?.x)
        expect((at('concrete')?.y ?? 0) - (at('stone-path')?.y ?? 0)).toBe(1)
    })

    it('turns a locomotive by its orientation', () => {
        const loco = one({ name: 'locomotive', orientation: 0.25 })
        expect(first(rotateBlueprint(loco, 1)).orientation).toBe(0.5)
        expect(first(rotateBlueprint(loco, 3)).orientation).toBe(0)
    })
})

describe('flipBlueprint', () => {
    beforeAll(loadTestData)

    it('swaps a splitter facing north between left and right priority', () => {
        const splitter = new Blueprint({
            entities: [
                {
                    entity_number: 1,
                    name: 'splitter',
                    position: { x: 1, y: 0.5 },
                    input_priority: 'left',
                    output_priority: 'right',
                } as never,
            ],
        })
        const out = first(flipBlueprint(splitter, 'horizontal'))
        expect([out.input_priority, out.output_priority]).toEqual(['right', 'left'])
    })

    it('mirrors a locomotive by its orientation', () => {
        // East-facing (0.25) mirrored left-right faces west (0.75); top-bottom keeps east.
        const loco = one({ name: 'locomotive', orientation: 0.25 })
        expect(first(flipBlueprint(loco, 'horizontal')).orientation).toBe(0.75)
        expect(first(flipBlueprint(loco, 'vertical')).orientation).toBe(0.25)
    })

    it('refuses what the game cannot mirror', () => {
        const stop = new Blueprint({
            entities: [{ entity_number: 1, name: 'train-stop', position: { x: 1, y: 1 } }],
        })
        expect(() => flipBlueprint(stop, 'horizontal')).toThrow(IllegalFlipError)
    })
})
