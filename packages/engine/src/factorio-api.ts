import {
    beltItemsPerSecond,
    FD,
    InvalidRecipeError,
    itemsPerSecond,
    machinesForBelt,
    type Book,
} from '@probe/editor/core'
import { BlueprintNotFoundError, UnknownPrototypeError } from './errors'
import { ScriptBlueprint } from './script-blueprint'

/**
 * The global `factorio` a script sees. It reads the book it was given and the
 * loaded game data, and it never writes to the book.
 */
export class FactorioApi {
    readonly #book: Book | undefined

    public constructor(book?: Book) {
        this.#book = book
    }

    /**
     * An independent copy of the one blueprint in the book with this label.
     * Labels starting with '#' (the #code book) are not searched. A label two
     * blueprints share throws AmbiguousLabelError.
     */
    public get_blueprint(label: string): ScriptBlueprint {
        if (this.#book === undefined) throw new BlueprintNotFoundError('no book is loaded')
        const path = this.#book.findByLabel(label)
        if (path === undefined) throw new BlueprintNotFoundError(`no blueprint labelled "${label}"`)
        return new ScriptBlueprint(this.#book.getBlueprint(path))
    }

    /**
     * How many machines of this kind fill a belt with the recipe's main product:
     * the belt rate divided by one machine's output, rounded up.
     */
    public machines_for_belt(belt: string, recipe: string, machine: string): number {
        const beltPrototype = FD.entities[belt]
        if (beltPrototype === undefined || beltPrototype.type !== 'transport-belt') {
            throw new UnknownPrototypeError(`"${belt}" is not a transport belt`)
        }
        const recipePrototype = FD.recipes[recipe]
        if (recipePrototype === undefined) {
            throw new UnknownPrototypeError(`"${recipe}" is not a recipe`)
        }
        const machinePrototype = FD.entities[machine]
        if (
            machinePrototype === undefined ||
            (machinePrototype.type !== 'assembling-machine' && machinePrototype.type !== 'furnace')
        ) {
            throw new UnknownPrototypeError(`"${machine}" is not a crafting machine`)
        }
        const speed = (machinePrototype as { crafting_speed?: number }).crafting_speed ?? 1
        const machineCategories = (machinePrototype as { crafting_categories?: string[] })
            .crafting_categories
        const recipeCategories = (recipePrototype as { categories?: string[] }).categories ?? []
        if (!recipeCategories.some(c => machineCategories?.includes(c))) {
            throw new InvalidRecipeError(machine, recipe, 'it cannot craft it')
        }

        const product = mainProduct(recipePrototype)
        const beltSpeed = (beltPrototype as { speed?: unknown }).speed
        if (typeof beltSpeed !== 'number') throw new UnknownPrototypeError(`"${belt}" has no speed`)
        const perMachine = itemsPerSecond(recipePrototype, speed, product)
        return machinesForBelt(perMachine, beltItemsPerSecond(beltSpeed))
    }
}

/** The result a recipe is known by: its main_product, or its only result. */
function mainProduct(recipe: { main_product?: string; results?: unknown }): string {
    if (typeof recipe.main_product === 'string') return recipe.main_product
    const results = Array.isArray(recipe.results) ? (recipe.results as { name: string }[]) : []
    const [first] = results
    if (first === undefined) throw new UnknownPrototypeError('the recipe has no results')
    return first.name
}
