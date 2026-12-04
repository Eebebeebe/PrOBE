import type { ProductPrototype, RecipePrototype } from 'factorio:prototype'
import { recipeResults } from './factorioData'

/*
    Production rates, without quality. Pure functions over prototypes: a
    machine's crafting speed comes in as a number, so the same code serves
    a placed entity, a script and a test.

    Measured rules: a craft takes `energy_required` seconds at speed 1, and
    defaults to 0.5 when absent. Each result comes out with its amount times its
    probability, so uranium-processing gives 0.007 U-235 per craft in
    expectation, not a whole item.
*/

/** The time a recipe takes when it sets no energy_required. */
export const DEFAULT_CRAFTING_TIME = 0.5

/** Items a transport belt carries per second: both lanes, eight items per tile. */
const ITEMS_PER_TILE_PER_LANE = 4
const TICKS_PER_SECOND = 60

/** Crafting speed with module bonuses applied, as the game multiplies it. */
export function craftingSpeed(base: number, moduleSpeedBonus: number): number {
    return base * (1 + moduleSpeedBonus)
}

/** Crafts a machine of this speed finishes each second. */
export function craftsPerSecond(recipe: RecipePrototype, machineSpeed: number): number {
    const time = recipe.energy_required ?? DEFAULT_CRAFTING_TIME
    return machineSpeed / time
}

/**
 * The expected amount of one named result per second: crafts per second times
 * the result's amount times its probability. Zero if the recipe does not make it.
 */
export function itemsPerSecond(
    recipe: RecipePrototype,
    machineSpeed: number,
    name: string
): number {
    const perCraft = craftsPerSecond(recipe, machineSpeed)
    return recipeResults(recipe)
        .filter(product => product.name === name)
        .reduce((sum, product) => sum + perCraft * expectedAmount(product), 0)
}

/** Items a transport belt of this speed carries per second, one lane each side. */
export function beltItemsPerSecond(beltSpeed: number): number {
    return beltSpeed * TICKS_PER_SECOND * ITEMS_PER_TILE_PER_LANE * 2
}

/**
 * How many machines fill a belt of `beltRate` items per second, each making
 * `perMachine`. Rounds up, with a tolerance so float error cannot add a machine.
 */
export function machinesForBelt(perMachine: number, beltRate: number): number {
    return Math.ceil(beltRate / perMachine - 1e-9)
}

/**
 * A result's expected amount per craft: a probability (or the shared-probability
 * band the exporter writes for 2.1 results) times the amount, or the midpoint of
 * amount_min and amount_max.
 */
function expectedAmount(product: ProductPrototype): number {
    const p = product as ProductPrototype & {
        probability?: number
        shared_probability?: { min: number; max: number }
        amount_min?: number
        amount_max?: number
    }
    const probability =
        p.probability ??
        (p.shared_probability ? p.shared_probability.max - p.shared_probability.min : 1)
    const amount =
        p.amount ??
        (p.amount_min !== undefined && p.amount_max !== undefined
            ? (p.amount_min + p.amount_max) / 2
            : 1)
    return amount * probability
}
