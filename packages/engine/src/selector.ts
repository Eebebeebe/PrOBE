import type { Entity } from '@probe/editor/core'

/*
    Selectors for filter_entity. A selector is a prototype name, a type, or an
    alias that stands for a family. Aliases use the script's snake_case spelling.
*/

const ALIASES: Record<string, { types?: readonly string[]; type?: string }> = {
    belt: { types: ['transport-belt', 'underground-belt', 'splitter'] },
    assembly_machine: { type: 'assembling-machine' },
}

/** Whether the entity matches the selector: an alias, a prototype name, or a type. */
export function matchesSelector(entity: Entity, selector: string): boolean {
    const alias = ALIASES[selector]
    if (alias !== undefined) {
        if (alias.types !== undefined) return alias.types.includes(entity.type)
        if (alias.type !== undefined) return entity.type === alias.type
    }
    return entity.name === selector || entity.type === selector
}
