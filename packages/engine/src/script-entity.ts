import type { Entity } from '@probe/editor/core'

/**
 * An entity as a script sees it. It holds the core Entity privately, so a
 * script can read and change it only through these members.
 */
export class ScriptEntity {
    readonly #entity: Entity

    public constructor(entity: Entity) {
        this.#entity = entity
    }

    public get name(): string {
        return this.#entity.name
    }

    public get type(): string {
        return this.#entity.type
    }

    public get position(): { x: number; y: number } {
        const { x, y } = this.#entity.position
        return { x, y }
    }

    public get direction(): number {
        return this.#entity.direction
    }

    public get quality(): string {
        return this.#entity.quality
    }

    public get recipe(): string | undefined {
        return this.#entity.recipe
    }

    /**
     * Sets the recipe, and optionally its quality. Throws InvalidRecipeError
     * for a recipe this machine cannot craft, as the core does.
     */
    public set_recipe(recipe: string, quality?: string): void {
        this.#entity.setRecipe(recipe, quality)
    }
}
