import { FD, InvalidQualityError } from '@probe/editor/core'
import type { ScriptEntity } from './script-entity'
import { EmptyQueryError } from './errors'
import { upgradeResolver } from './upgrade-resolver'

export interface UpgradeOptions {
    /** A quality name to give every upgraded entity, or 'keep' (the default) to keep each one's own. */
    quality?: string
}

/**
 * A set of entities a script selected. Queries are immutable: filter returns a
 * new query and leaves this one as it was. Every member that changes entities
 * returns the query, so calls can be chained.
 */
export class EntityQuery implements Iterable<ScriptEntity> {
    readonly #entities: readonly ScriptEntity[]

    public constructor(entities: readonly ScriptEntity[]) {
        this.#entities = [...entities]
    }

    public [Symbol.iterator](): Iterator<ScriptEntity> {
        return this.#entities[Symbol.iterator]()
    }

    public get count(): number {
        return this.#entities.length
    }

    /** The first entity; throws EmptyQueryError when the query matched nothing. */
    public first(): ScriptEntity {
        const [first] = this.#entities
        if (first === undefined) throw new EmptyQueryError()
        return first
    }

    public all(): ScriptEntity[] {
        return [...this.#entities]
    }

    public filter(predicate: (entity: ScriptEntity) => boolean): EntityQuery {
        return new EntityQuery(this.#entities.filter(predicate))
    }

    /** Sets the recipe on every entity in the query, stopping at the first one that cannot take it. */
    public set_recipe(recipe: string, quality?: string): this {
        for (const entity of this.#entities) entity.set_recipe(recipe, quality)
        return this
    }

    /**
     * Upgrades every entity in the query to the tier of `target` within its own
     * family: `fast-transport-belt` takes a yellow underground to
     * `fast-underground-belt` and a yellow splitter to `fast-splitter`. Every
     * entity's family and target tier are resolved before any is changed. If a
     * change then fails (for example an express pair that a yellow underground
     * cannot reach), the ones already changed are put back and the error is
     * rethrown, so the query is left as it was.
     */
    public upgrade_all(target: string, opts: UpgradeOptions = {}): this {
        const resolver = upgradeResolver()
        const quality =
            opts.quality === undefined || opts.quality === 'keep' ? undefined : opts.quality
        if (quality !== undefined) checkQuality(quality)

        const plan = this.#entities.map(entity => ({
            entity,
            to: resolver.equivalent(entity.name, target),
            before: { name: entity.name, quality: entity.quality },
        }))

        const applied: (typeof plan)[number][] = []
        try {
            for (const step of plan) {
                step.entity.upgrade(step.to, quality)
                applied.push(step)
            }
        } catch (error) {
            for (const step of [...applied].reverse()) {
                step.entity.upgrade(step.before.name, step.before.quality)
            }
            throw error
        }
        return this
    }
}

/** Throws InvalidQualityError unless the name is a quality the game has and that a player can pick. */
function checkQuality(quality: string): void {
    const proto = FD.qualities[quality] as { hidden?: boolean } | undefined
    if (proto === undefined || proto.hidden === true) throw new InvalidQualityError(quality)
}
