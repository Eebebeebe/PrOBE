import type { BookEntryInfo } from '@probe/editor/core'

/*
    The label list that replaces the BP Book Index slider (PLAN.md 4.8). One entry
    per blueprint in the book, in flattened order, which is the order
    Book.selectBlueprint counts in: nested books are expanded where they sit and
    planners are left out. `index` is that flattened index, so clicking an entry
    can go straight to BookSession.selectBlueprint.

    Pure: it reads the entries Book.entries() returns and the active index, and
    builds no DOM.
*/

export interface BookLabel {
    /** The flattened index selectBlueprint takes. */
    index: number
    /** The blueprint's label, as stored. Empty when it has none. */
    label: string
    /** How many nested books the blueprint sits inside. 0 at the top level. */
    depth: number
    /** Whether this is the blueprint the book has open. */
    active: boolean
}

/** One label per blueprint of the book, with the open one marked. */
export function blueprintLabels(
    entries: readonly BookEntryInfo[],
    activeIndex: number | undefined
): BookLabel[] {
    const out: BookLabel[] = []
    const walk = (list: readonly BookEntryInfo[], depth: number): void => {
        for (const entry of list) {
            if (entry.kind === 'blueprint') {
                const index = out.length
                out.push({
                    index,
                    label: entry.label ?? '',
                    depth,
                    active: index === activeIndex,
                })
            } else if (entry.kind === 'book') {
                walk(entry.children ?? [], depth + 1)
            }
        }
    }
    walk(entries, 0)
    return out
}
