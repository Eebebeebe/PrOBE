import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import { loadTestData } from '../helpers/load-test-data'

/*
    Blueprint.withoutHistory (History.withoutRecording): changes applied
    without being stored as undo steps. Scripts build fresh blueprints, so the
    undo stack would only cost memory there. The speed and memory comparison
    is in the plan (3b.8); this file checks behaviour only.
*/

const chest = (x: number, y: number) => ({ name: 'wooden-chest', position: { x, y } })

const empty = (): Blueprint => new Blueprint({ entities: [], wires: [] } as never)

beforeAll(() => {
    loadTestData()
})

describe('Blueprint.withoutHistory', () => {
    it('keeps an ordinary change undoable', () => {
        const bp = empty()
        bp.createEntity(chest(0, 0) as never)
        expect(bp.entities.size).toBe(1)

        expect(bp.history.undo()).toBe(true)
        expect(bp.entities.size).toBe(0)
    })

    it('applies the changes it runs, with the same result as recording them', () => {
        const recorded = empty()
        const bypassed = empty()
        for (let i = 0; i < 200; i++) recorded.createEntity(chest(i, 0) as never)
        bypassed.withoutHistory(() => {
            for (let i = 0; i < 200; i++) bypassed.createEntity(chest(i, 0) as never)
        })

        const positions = (bp: Blueprint) =>
            bp.entities
                .valuesArray()
                .map(e => `${e.position.x},${e.position.y}`)
                .sort()
        expect(bypassed.entities.size).toBe(200)
        expect(positions(bypassed)).toEqual(positions(recorded))
    })

    it('stores nothing: there is no undo step for what it ran', () => {
        const bp = empty()
        bp.withoutHistory(() => {
            bp.createEntity(chest(0, 0) as never)
            bp.createEntity(chest(1, 0) as never)
        })

        expect(bp.entities.size).toBe(2)
        expect(bp.history.undo()).toBe(false)
        expect(bp.entities.size).toBe(2)
    })

    it('leaves earlier recorded steps undoable, and does not undo its own changes', () => {
        const bp = empty()
        bp.createEntity(chest(0, 0) as never)
        bp.withoutHistory(() => bp.createEntity(chest(5, 0) as never))

        expect(bp.history.undo()).toBe(true)
        expect(bp.entities.size).toBe(1)
        expect(bp.history.undo()).toBe(false)
    })

    it('still records a transaction that was open before it ran', () => {
        const bp = empty()
        bp.history.startTransaction('outer')
        bp.withoutHistory(() => bp.createEntity(chest(0, 0) as never))
        bp.history.commitTransaction()

        expect(bp.entities.size).toBe(1)
        expect(bp.history.undo()).toBe(true)
        expect(bp.entities.size).toBe(0)
    })

    it('restores recording once it returns, even when fn throws', () => {
        const bp = empty()
        expect(() =>
            bp.withoutHistory(() => {
                bp.createEntity(chest(0, 0) as never)
                throw new Error('boom')
            })
        ).toThrow('boom')

        bp.createEntity(chest(1, 0) as never)
        expect(bp.history.undo()).toBe(true)
        expect(bp.entities.size).toBe(1)
    })
})
