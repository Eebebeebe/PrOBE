import type { ScriptEntity } from './script-entity'
import { EmptyQueryError } from './errors'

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
}
