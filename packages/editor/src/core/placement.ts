import { IPoint } from '../types'
import type { PositionGrid } from './PositionGrid'

/*
    What placing one entity at a spot would do, decided from the destination
    grid as it stands. The editor's paste preview and its placement both ask
    this, so the green/red tint and the click agree (issue #163, #181).

    - 'replace': a fast-replaceable entity of the same group is there; it is
      swapped in place.
    - 'rotate': the same entity is there facing another way; it is turned.
    - 'create': the area is free; a new entity goes down.
    - 'blocked': nothing can go there.

    Pure: reads the grid, changes nothing. Two entities planned against the
    same grid are not checked against each other - plan them all before
    placing any, as PaintBlueprintContainer does.
*/
export type EntityPlacement =
    | { type: 'replace' }
    | { type: 'rotate' }
    | { type: 'create' }
    | { type: 'blocked' }

export function planEntityPlacement(
    grid: PositionGrid,
    name: string,
    position: IPoint,
    direction: number
): EntityPlacement {
    if (grid.checkFastReplaceableGroup(name, direction, position)) return { type: 'replace' }

    if (grid.checkSameEntityAndDifferentDirection(name, direction, position)) {
        return { type: 'rotate' }
    }

    return grid.isAreaAvailable(name, position, direction)
        ? { type: 'create' }
        : { type: 'blocked' }
}
