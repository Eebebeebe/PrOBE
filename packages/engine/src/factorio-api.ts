import {
    beltItemsPerSecond,
    FD,
    InvalidRecipeError,
    itemsPerSecond,
    machinesForBelt,
    recipeCategories,
    type Book,
} from '@probe/editor/core'
import { BlueprintNotFoundError, UnknownPrototypeError } from './errors'
import { ScriptBlueprint } from './script-blueprint'

/** A transport belt tier as a script sees it. */
export interface BeltInfo {
    readonly name: string
    /** Items the belt carries per second, both lanes, at no quality. */
    readonly throughput: number
}

/** A recipe as a script sees it. */
export interface RecipeInfo {
    readonly name: string
    /**
     * Items per second of the recipe's main product, made by one machine at
     * quality normal. Throws if the machine is not a crafting machine or cannot
     * craft the recipe.
     */
    rate(machine: string): number
}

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
     * The quality names the game data has, from normal up to the highest level.
     * quality-unknown is hidden, so it is left out, as it is in the GUI.
     */
    public qualities(): string[] {
        return Object.values(FD.qualities)
            .filter(q => q !== undefined && q.hidden !== true)
            .sort((a, b) => (a?.level ?? 0) - (b?.level ?? 0))
            .map(q => q?.name ?? '')
    }

    /** A transport belt tier by name. Throws UnknownPrototypeError for anything else. */
    public belt(name: string): BeltInfo {
        const beltPrototype = FD.entities[name]
        if (beltPrototype === undefined || beltPrototype.type !== 'transport-belt') {
            throw new UnknownPrototypeError(`"${name}" is not a transport belt`)
        }
        const beltSpeed = (beltPrototype as { speed?: unknown }).speed
        if (typeof beltSpeed !== 'number') throw new UnknownPrototypeError(`"${name}" has no speed`)
        return { name, throughput: beltItemsPerSecond(beltSpeed) }
    }

    /** A recipe by name. Throws UnknownPrototypeError if the game data has no such recipe. */
    public recipe(name: string): RecipeInfo {
        const recipePrototype = FD.recipes[name]
        if (recipePrototype === undefined) {
            throw new UnknownPrototypeError(`"${name}" is not a recipe`)
        }
        return {
            name,
            rate: (machine: string): number => {
                const speed = this.#crafterSpeed(name, recipePrototype, machine)
                return itemsPerSecond(recipePrototype, speed, mainProduct(recipePrototype))
            },
        }
    }

    /**
     * How many machines of this kind fill a belt with the recipe's main product:
     * the belt rate divided by one machine's output, rounded up.
     */
    public machines_for_belt(belt: string, recipe: string, machine: string): number {
        const beltRate = this.belt(belt).throughput
        const perMachine = this.recipe(recipe).rate(machine)
        return machinesForBelt(perMachine, beltRate)
    }

    /**
     * The crafting speed of a machine that can craft this recipe. Throws
     * UnknownPrototypeError for a name that is not a crafting machine, and
     * InvalidRecipeError when the machine's categories do not include the recipe's.
     */
    #crafterSpeed(
        recipeName: string,
        recipe: Parameters<typeof recipeCategories>[0],
        machine: string
    ): number {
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
        const categories = recipeCategories(recipe)
        if (!categories.some(c => machineCategories?.includes(c))) {
            throw new InvalidRecipeError(machine, recipeName, 'it cannot craft it')
        }
        return speed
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
