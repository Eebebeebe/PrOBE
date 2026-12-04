import { FD } from '@probe/editor/core'
import { UnknownPrototypeError } from './errors'

/*
    Tier order for upgrades. A family is the set of prototypes that fast-replace
    each other: transport belts, underground belts and splitters. Each family
    has its own fast_replaceable_group (FD overrides the group of undergrounds
    and splitters, so the three never mix), and its tiers are the chain of
    next_upgrade links in the game data: transport -> fast -> express -> turbo.
*/

/** The entity types whose tiers the resolver knows. */
const TIERED_TYPES: ReadonlySet<string> = new Set([
    'transport-belt',
    'underground-belt',
    'splitter',
])

interface TierPrototype {
    type: string
    fast_replaceable_group?: string
    next_upgrade?: string
}

interface TierPosition {
    family: string
    index: number
}

/** Maps every tier of a belt, underground or splitter family to the next one and to the same tier of another family member. */
export class UpgradeResolver {
    readonly #chains = new Map<string, readonly string[]>()
    readonly #positions = new Map<string, TierPosition>()

    /** Builds the chains from prototypes keyed by name, as FD.entities is. Throws if a family has two starting tiers. */
    public constructor(entities: Readonly<Record<string, unknown>>) {
        const tiers = new Map<string, TierPrototype & { fast_replaceable_group: string }>()
        for (const [name, raw] of Object.entries(entities)) {
            const proto = raw as TierPrototype
            if (TIERED_TYPES.has(proto.type) && proto.fast_replaceable_group !== undefined) {
                tiers.set(name, { ...proto, fast_replaceable_group: proto.fast_replaceable_group })
            }
        }

        const successors = new Set<string>()
        for (const proto of tiers.values()) {
            if (proto.next_upgrade !== undefined) successors.add(proto.next_upgrade)
        }

        for (const [start, proto] of tiers) {
            if (successors.has(start)) continue
            const family = proto.fast_replaceable_group
            if (this.#chains.has(family)) {
                throw new Error(`family ${family} has two first tiers, ${start} and another`)
            }
            const chain: string[] = []
            let current: string | undefined = start
            while (current !== undefined && tiers.get(current)?.fast_replaceable_group === family) {
                if (chain.includes(current)) throw new Error(`next_upgrade of ${family} loops`)
                this.#positions.set(current, { family, index: chain.length })
                chain.push(current)
                current = tiers.get(current)?.next_upgrade
            }
            this.#chains.set(family, chain)
        }
    }

    /** The family a prototype belongs to, or undefined if it has no tiers. */
    public familyOf(name: string): string | undefined {
        return this.#positions.get(name)?.family
    }

    /** The tiers of a family, lowest first. */
    public tiersOf(family: string): readonly string[] {
        const chain = this.#chains.get(family)
        if (chain === undefined)
            throw new UnknownPrototypeError(`"${family}" is not an upgrade family`)
        return chain
    }

    /** The next tier up in the same family, or undefined for the top tier or a prototype with no tiers. */
    public next(name: string): string | undefined {
        const position = this.#positions.get(name)
        if (position === undefined) return undefined
        return this.#chains.get(position.family)?.[position.index + 1]
    }

    /**
     * The prototype `entity` becomes when it takes the tier that `target` is in
     * its own family. `fast-transport-belt` is tier 1, so an underground at tier
     * 0 maps to `fast-underground-belt`. Throws UnknownPrototypeError when
     * either name has no tier, or the family has no such tier.
     */
    public equivalent(entity: string, target: string): string {
        const wanted = this.#positions.get(target)
        if (wanted === undefined) {
            throw new UnknownPrototypeError(
                `"${target}" is not a transport belt, underground belt or splitter`
            )
        }
        const own = this.#positions.get(entity)
        if (own === undefined) {
            throw new UnknownPrototypeError(
                `"${entity}" is not a transport belt, underground belt or splitter, so it has no ${target} tier`
            )
        }
        const chain = this.tiersOf(own.family)
        const mapped = chain[wanted.index]
        if (mapped === undefined) {
            throw new UnknownPrototypeError(
                `${own.family} has no tier ${wanted.index} for ${entity}`
            )
        }
        return mapped
    }
}

let cache: { entities: object; resolver: UpgradeResolver } | undefined

/** The resolver for the data loaded into FD, rebuilt if FD gets new entities. */
export function upgradeResolver(): UpgradeResolver {
    const entities = FD.entities
    if (cache?.entities !== entities) {
        cache = { entities, resolver: new UpgradeResolver(entities) }
    }
    return cache.resolver
}
