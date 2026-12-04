import { FD } from '@probe/editor/core'
import { GuiSpecError } from './errors'

/*
    What a program asks the user for (plan 3c.3). A spec maps each argument
    name to `{type}`. A ParamType says which values are allowed: `options`
    lists them for the page's dropdown, and `validate` rejects anything else.
*/

export interface ParamType {
    options(): string[]
    validate(value: unknown): boolean
}

export type GuiSpec = Record<string, { type: string }>

export class ParamTypeRegistry {
    readonly #types = new Map<string, ParamType>()

    public register(name: string, type: ParamType): this {
        this.#types.set(name, type)
        return this
    }

    public get(name: string): ParamType | undefined {
        return this.#types.get(name)
    }
}

/** The built-in types: belts, the recipes an assembling machine can craft, and qualities. */
export function defaultParamTypes(): ParamTypeRegistry {
    // Hidden qualities (quality-unknown) are not ones a player can pick.
    const qualities = Object.values(FD.qualities)
        .filter(q => q !== undefined && q.hidden !== true)
        .map(q => q?.name ?? '')
        .sort()
    const belts = Object.values(FD.entities)
        .filter(e => e?.type === 'transport-belt')
        .map(e => e?.name ?? '')
        .sort()
    const machineCategories = new Set(
        (FD.entities['assembling-machine-2'] as { crafting_categories?: string[] } | undefined)
            ?.crafting_categories ?? []
    )
    const recipes = Object.values(FD.recipes)
        .filter(r => {
            const categories = (r as { categories?: string[] }).categories ?? []
            return categories.some(c => machineCategories.has(c))
        })
        .map(r => r?.name ?? '')
        .sort()

    return new ParamTypeRegistry()
        .register('belt_type', {
            options: () => belts,
            validate: value => typeof value === 'string' && belts.includes(value),
        })
        .register('assembly_machine_recipe', {
            options: () => recipes,
            validate: value => typeof value === 'string' && recipes.includes(value),
        })
        .register('quality', {
            options: () => qualities,
            validate: value => typeof value === 'string' && qualities.includes(value),
        })
}

/** Throws GuiSpecError unless every field names a type the registry knows. */
export function validateSpec(spec: unknown, types: ParamTypeRegistry): GuiSpec {
    if (typeof spec !== 'object' || spec === null || Array.isArray(spec)) {
        throw new GuiSpecError('the GUI spec must be an object')
    }
    for (const [field, description] of Object.entries(spec)) {
        const type = (description as { type?: unknown } | null)?.type
        if (typeof type !== 'string') throw new GuiSpecError(`field "${field}" has no type`)
        if (types.get(type) === undefined) {
            throw new GuiSpecError(`field "${field}" has an unknown type "${type}"`)
        }
    }
    return spec as GuiSpec
}

/** The fields the page draws, each with the options its type offers. */
export function specToFields(
    spec: GuiSpec,
    types: ParamTypeRegistry
): { name: string; type: string; options: string[] }[] {
    return Object.entries(spec).map(([name, { type }]) => ({
        name,
        type,
        options: types.get(type)?.options() ?? [],
    }))
}

/**
 * The arguments a program's instance() receives, from the values the user
 * gave. Every field needs a value, and each value must pass its type's check.
 */
export function fieldsToArgs(
    spec: GuiSpec,
    values: Record<string, unknown>,
    types: ParamTypeRegistry
): Record<string, unknown> {
    const args: Record<string, unknown> = {}
    for (const [name, { type }] of Object.entries(spec)) {
        if (!(name in values)) throw new GuiSpecError(`no value for "${name}"`)
        const value = values[name]
        const check = types.get(type)
        if (check === undefined || !check.validate(value)) {
            throw new GuiSpecError(`"${String(value)}" is not a valid ${type} for "${name}"`)
        }
        args[name] = value
    }
    return args
}
