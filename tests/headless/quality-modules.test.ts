import { beforeAll, describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import type { Entity } from '../../packages/editor/src/core/Entity'
import { loadTestData } from '../helpers/load-test-data'

/*
    A module is `{ id: { name, quality }, items: { in_inventory } }` in the
    blueprint. Writing the module list must not strip the quality of a module
    that stays where it was, and pasting settings must carry the source
    module's quality to the target.
*/
const MODULE_INVENTORY = 4

function machine(items?: unknown[]): { bp: Blueprint; e: Entity } {
    const bp = new Blueprint({
        entities: [
            {
                entity_number: 1,
                name: 'assembling-machine-3',
                position: { x: 0.5, y: 0.5 },
                ...(items ? { items } : {}),
            } as never,
        ],
    })
    const e = bp.entities.get(1)
    if (!e) throw new Error('entity missing')
    return { bp, e }
}
const moduleItems = (bp: Blueprint): unknown[] =>
    (bp.serialize().entities?.[0].items as unknown[] | undefined) ?? []

describe('module quality on writes', () => {
    beforeAll(loadTestData)

    it('keeps the quality of a module whose slot is written again with the same name', () => {
        const { bp, e } = machine([
            {
                id: { name: 'speed-module-3', quality: 'rare' },
                items: { in_inventory: [{ inventory: MODULE_INVENTORY, stack: 0 }] },
            },
            {
                id: { name: 'speed-module-3', quality: 'epic' },
                items: { in_inventory: [{ inventory: MODULE_INVENTORY, stack: 1 }] },
            },
        ])
        // The dialog's path: names in, names out, one slot removed.
        e.modules = ['speed-module-3', undefined]
        expect(moduleItems(bp)).toEqual([
            {
                id: { name: 'speed-module-3', quality: 'rare' },
                items: { in_inventory: [{ inventory: MODULE_INVENTORY, stack: 0 }] },
            },
        ])
    })

    it('carries the source module quality when pasting settings', () => {
        const bp = new Blueprint({
            entities: [
                {
                    entity_number: 1,
                    name: 'assembling-machine-3',
                    position: { x: 0.5, y: 0.5 },
                    items: [
                        {
                            id: { name: 'speed-module-3', quality: 'rare' },
                            items: { in_inventory: [{ inventory: MODULE_INVENTORY, stack: 0 }] },
                        },
                    ],
                },
                { entity_number: 2, name: 'assembling-machine-3', position: { x: 4.5, y: 0.5 } },
            ],
        })
        const [source, target] = [bp.entities.get(1), bp.entities.get(2)]
        if (!source || !target) throw new Error('entities missing')
        target.pasteSettings(source)
        expect(target.modules[0]).toBe('speed-module-3')
        expect(
            (bp.serialize().entities?.[1].items as { id: { quality?: string } }[] | undefined)?.[0]
                .id.quality
        ).toBe('rare')
    })

    it('writes the same module at two qualities as two entries, one per slot', () => {
        const { bp, e } = machine()
        e.moduleList = [
            { name: 'speed-module-3', quality: 'legendary' },
            { name: 'speed-module-3', quality: 'epic' },
        ]
        expect(moduleItems(bp)).toEqual([
            {
                id: { name: 'speed-module-3', quality: 'legendary' },
                items: { in_inventory: [{ inventory: MODULE_INVENTORY, stack: 0 }] },
            },
            {
                id: { name: 'speed-module-3', quality: 'epic' },
                items: { in_inventory: [{ inventory: MODULE_INVENTORY, stack: 1 }] },
            },
        ])
        expect(e.moduleList.slice(0, 2)).toEqual([
            { name: 'speed-module-3', quality: 'legendary' },
            { name: 'speed-module-3', quality: 'epic' },
        ])
    })
})
