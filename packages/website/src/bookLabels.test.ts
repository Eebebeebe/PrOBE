import { describe, expect, it } from 'vite-plus/test'
import type { BookEntryInfo } from '@probe/editor/core'
import { blueprintLabels } from './bookLabels'

const bp = (path: number[], label?: string): BookEntryInfo => ({ path, kind: 'blueprint', label })

describe('blueprintLabels', () => {
    it('gives one label per blueprint, in the order selectBlueprint counts', () => {
        const entries: BookEntryInfo[] = [
            bp([0], 'first'),
            {
                path: [1],
                kind: 'book',
                label: '#code',
                children: [bp([1, 0], 'belt filler')],
            },
            bp([2], 'last'),
        ]

        expect(blueprintLabels(entries, 1)).toEqual([
            { index: 0, label: 'first', depth: 0, active: false },
            { index: 1, label: 'belt filler', depth: 1, active: true },
            { index: 2, label: 'last', depth: 0, active: false },
        ])
    })

    it('marks nothing when no blueprint is open', () => {
        const labels = blueprintLabels([bp([0], 'a'), bp([1], 'b')], undefined)
        expect(labels.map(l => l.active)).toEqual([false, false])
    })

    it('leaves planners out, as the flattened index does', () => {
        const entries: BookEntryInfo[] = [
            { path: [0], kind: 'upgrade-planner', label: 'up' },
            bp([1], 'only'),
        ]
        expect(blueprintLabels(entries, 0)).toEqual([
            { index: 0, label: 'only', depth: 0, active: true },
        ])
    })

    it('gives an empty label for a blueprint without one', () => {
        expect(blueprintLabels([bp([0])], 0)).toEqual([
            { index: 0, label: '', depth: 0, active: true },
        ])
    })

    it('returns an empty list for a book with no blueprints', () => {
        expect(blueprintLabels([], undefined)).toEqual([])
    })
})
