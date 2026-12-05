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

/*
    Quality, measured in tools/oracle/fixtures/quality.json (Factorio 2.1.25).
    The constants below are copies of the fixture's values; a test in
    tests/headless/rates-quality.test.ts reads the fixture and fails if they differ.
*/

/** Each quality level adds this much to a crafting machine's speed and to positive module effects: 1 + 0.3 × level. */
export const QUALITY_BONUS_PER_LEVEL = 0.3

/** Beacon distribution effectivity at quality normal, as the fixture's base prototype value. */
export const BEACON_DISTRIBUTION_EFFECTIVITY = 1.5

/** Beacon distribution effectivity added per quality level, as the fixture states it. */
export const BEACON_EFFECTIVITY_BONUS_PER_LEVEL = 0.2

/** A machine's consumption bonus cannot go below this, however many efficiency modules it holds. */
export const MIN_CONSUMPTION_BONUS = -0.8

/**
 * The crafting speed multiplier a quality level gives: normal 1, uncommon 1.3,
 * rare 1.6, epic 1.9, legendary 2.5.
 */
export function qualityMultiplier(level: number): number {
    return 1 + QUALITY_BONUS_PER_LEVEL * level
}

/**
 * A module effect at its module's quality. Positive effects are scaled by the
 * quality multiplier; negative ones are left as they are.
 */
export function scaledModuleEffect(effect: number, moduleLevel: number): number {
    return effect > 0 ? effect * qualityMultiplier(moduleLevel) : effect
}

/** The distribution effectivity of a beacon at a quality level: 1.5 + 0.2 × level. */
export function beaconEffectivity(beaconLevel: number): number {
    return BEACON_DISTRIBUTION_EFFECTIVITY + BEACON_EFFECTIVITY_BONUS_PER_LEVEL * beaconLevel
}

/** One module as the rates see it: its prototype effects and its quality level. */
export interface ModuleEffects {
    readonly speed?: number
    readonly consumption?: number
    readonly level: number
}

/** The sum of the speed effects of the modules, each scaled by its own quality. */
export function moduleSpeedBonus(modules: readonly ModuleEffects[]): number {
    return modules.reduce(
        (sum, m) => sum + (m.speed === undefined ? 0 : scaledModuleEffect(m.speed, m.level)),
        0
    )
}

/**
 * The sum of the consumption effects, each scaled by its module's quality,
 * floored at MIN_CONSUMPTION_BONUS.
 */
export function moduleConsumptionBonus(modules: readonly ModuleEffects[]): number {
    const sum = modules.reduce(
        (total, m) =>
            total + (m.consumption === undefined ? 0 : scaledModuleEffect(m.consumption, m.level)),
        0
    )
    return Math.max(sum, MIN_CONSUMPTION_BONUS)
}

/** The inputs of a machine's crafting speed at a quality. */
export interface QualifiedSpeedInputs {
    /** The machine's quality level (0 normal, 1 uncommon, … 5 legendary). */
    readonly machineLevel: number
    /** Speed modules in the machine itself. */
    readonly modules?: readonly ModuleEffects[]
    /**
     * Speed modules of the beacons in range, each beacon with its quality level,
     * so beacon effects are counted with the beacon's distribution effectivity.
     */
    readonly beacons?: readonly {
        readonly level: number
        readonly modules: readonly ModuleEffects[]
    }[]
}

/**
 * Crafting speed at a quality, as the game multiplies it:
 *   base × qualityMultiplier(machine level) × (1 + module speed bonus + beacon speed bonus)
 * where each beacon's bonus is its modules' speed effects times that beacon's
 * distribution effectivity. With no modules and no beacons it is base × the quality multiplier.
 */
export function qualifiedCraftingSpeed(base: number, inputs: QualifiedSpeedInputs): number {
    const beaconBonus = (inputs.beacons ?? []).reduce(
        (sum, beacon) => sum + moduleSpeedBonus(beacon.modules) * beaconEffectivity(beacon.level),
        0
    )
    const bonus = moduleSpeedBonus(inputs.modules ?? []) + beaconBonus
    return base * qualityMultiplier(inputs.machineLevel) * (1 + bonus)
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
