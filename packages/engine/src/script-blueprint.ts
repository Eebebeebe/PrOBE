import {
    Blueprint,
    encode,
    flipBlueprint,
    pasteInto,
    railGridStep,
    rotateBlueprint,
    type OnConflict,
    type PasteConflict,
} from '@probe/editor/core'
import { EntityQuery } from './entity-query'
import { ScriptEntity } from './script-entity'
import { matchesSelector } from './selector'

export interface PasteOptions {
    /** Quarter turns clockwise, 0 to 3. */
    rotate?: number
    /** Mirror the source first. */
    flip?: 'horizontal' | 'vertical'
    /** What to do where something is already there. Default 'error'. */
    on_conflict?: OnConflict
}

export interface PasteSummary {
    /** How many entities the paste created. */
    created: number
    /** What was not placed, or was removed, for the on_conflict choice. */
    conflicts: PasteConflict[]
}

/**
 * The blueprint a script works on, exposed as `Blueprint`. It holds its own
 * core Blueprint, so nothing a script does reaches a blueprint the editor has
 * open, unless the script stores it through the book.
 */
export class ScriptBlueprint {
    readonly #bp: Blueprint

    /**
     * An empty blueprint, or a copy of `source`: the copy is independent, so
     * changes to the source afterwards do not show here.
     */
    public constructor(source?: Blueprint) {
        this.#bp = source === undefined ? new Blueprint() : source.clone()
    }

    /** Width in tiles, rounded up to an even number when the blueprint holds rails. */
    public get width(): number {
        return this.bounds().width
    }

    public get height(): number {
        return this.bounds().height
    }

    /** How many entities the blueprint holds. */
    public get entity_count(): number {
        return this.#bp.entities.size
    }

    public get label(): string | undefined {
        return this.#bp.label
    }

    public set label(label: string | undefined) {
        this.#bp.label = label
    }

    public get description(): string | undefined {
        return this.#bp.description
    }

    public set description(description: string | undefined) {
        this.#bp.description = description
    }

    /** The entities whose name, type or alias matches the selector, in the order they were placed. */
    public filter_entity(selector: string): EntityQuery {
        const matches = this.#bp.entities
            .valuesArray()
            .filter(entity => matchesSelector(entity, selector))
            .map(entity => new ScriptEntity(entity))
        return new EntityQuery(matches)
    }

    /**
     * Pastes `source` into this blueprint with its top-left corner at (x, y),
     * after the optional rotation and mirror. The source is not changed.
     */
    public paste(
        source: ScriptBlueprint,
        x: number,
        y: number,
        opts: PasteOptions = {}
    ): PasteSummary {
        let picked = source.#bp
        if (opts.rotate !== undefined) picked = rotateBlueprint(picked, opts.rotate)
        if (opts.flip !== undefined) {
            picked = flipBlueprint(picked, opts.flip === 'vertical' ? 'vertical' : 'horizontal')
        }

        const corner = picked.getBounds(railParityOf(picked))
        const result = pasteInto(
            this.#bp,
            picked,
            { x: x - corner.minX, y: y - corner.minY },
            { onConflict: opts.on_conflict ?? 'error' }
        )
        return { created: result.created.length, conflicts: result.conflicts }
    }

    /** The blueprint as a string the game can import. */
    public to_string(): Promise<string> {
        return encode(this.#bp)
    }

    private bounds() {
        return this.#bp.getBounds(railParityOf(this.#bp))
    }
}

function railParityOf(bp: Blueprint): { railParity: boolean } {
    const names = bp.entities.valuesArray().map(entity => entity.name)
    return { railParity: railGridStep(names) === 2 }
}
