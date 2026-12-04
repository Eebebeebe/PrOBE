import { IEntity, IPoint } from '../types'
import { Blueprint } from './Blueprint'
import type { Entity } from './Entity'

/*
    Rotated and mirrored copies of a whole blueprint, for scripts that paste a
    module turned or mirrored. Each entity goes through the same per-entity
    rules the editor's paste preview uses (Entity.getRotatedCopy /
    getFlippedCopy: which directions an entity may take, splitter sides,
    entities that cannot be mirrored throw IllegalFlipError). On top of that:
    wires come along by entity number, tiles move with the rest, and trains -
    which point by `orientation`, a fraction of a turn, not by `direction` -
    are turned too. The original is not changed.
*/

/** A copy turned clockwise by `quarterTurns` quarter turns (negative turns counter-clockwise). */
export function rotateBlueprint(bp: Blueprint, quarterTurns: number): Blueprint {
    const turns = ((Math.round(quarterTurns) % 4) + 4) % 4
    let out = bp
    for (let i = 0; i < turns; i++) {
        out = rebuild(
            out,
            e => {
                const raw = e.getRotatedCopy(false).serialize()
                if (raw.orientation !== undefined) raw.orientation = (raw.orientation + 0.25) % 1
                return raw
            },
            p => ({ x: -p.y, y: p.x })
        )
    }
    return turns === 0 ? bp.clone() : out
}

/**
 * A mirrored copy: 'horizontal' swaps left and right, 'vertical' swaps top and
 * bottom. Throws IllegalFlipError for a blueprint holding an entity the game
 * cannot mirror (train stops, rail signals).
 */
export function flipBlueprint(bp: Blueprint, axis: 'horizontal' | 'vertical'): Blueprint {
    const vertical = axis === 'vertical'
    return rebuild(
        bp,
        e => {
            const raw = e.getFlippedCopy(vertical).serialize()
            if (raw.orientation !== undefined) {
                raw.orientation = ((((vertical ? 0.5 : 1) - raw.orientation) % 1) + 1) % 1
            }
            return raw
        },
        p => (vertical ? { x: p.x, y: -p.y } : { x: -p.x, y: p.y })
    )
}

/** A new blueprint with every entity and tile mapped; everything else kept. */
function rebuild(
    bp: Blueprint,
    entity: (e: Entity) => IEntity,
    point: (p: IPoint) => IPoint
): Blueprint {
    const data = bp.serialize()
    const entities = bp.entities.valuesArray().map(entity)
    // Tiles are stored by their centre; the blueprint format wants the corner.
    const tiles = bp.tiles.valuesArray().map(t => {
        const c = point({ x: t.x, y: t.y })
        return { name: t.name, position: { x: c.x - 0.5, y: c.y - 0.5 } }
    })
    return new Blueprint(JSON.parse(JSON.stringify({ ...data, entities, tiles })))
}
