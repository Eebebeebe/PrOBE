/*
    Decides whether a keyboard event is aimed at text the user is typing into,
    in which case the editor's shortcuts must leave it alone.

    The check is duck-typed rather than `instanceof HTMLInputElement` and friends,
    so it runs in Vitest's node environment as well as in the browser: the unit
    test passes plain objects shaped like elements. Nothing here touches globals.
*/

/** The part of an Element this check reads. */
export interface EditableCandidate {
    tagName?: string
    isContentEditable?: boolean
    closest?: (selector: string) => unknown
}

/** Selector for the editor's own DOM panels, e.g. the code drawer. */
export const DOM_UI_SELECTOR = '[data-probe-dom-ui]'

/**
 * True when `target` is an input, a textarea, a contenteditable element, or sits
 * inside a `[data-probe-dom-ui]` panel. `null` and non-element targets (the
 * window, a plain object) are not editable.
 */
export function isEditableTarget(target: EventTarget | null | undefined): boolean {
    if (target === null || target === undefined || typeof target !== 'object') return false
    const el = target as EditableCandidate
    const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : ''
    if (tag === 'INPUT' || tag === 'TEXTAREA') return true
    if (el.isContentEditable === true) return true
    if (typeof el.closest === 'function' && el.closest(DOM_UI_SELECTOR) != null) return true
    return false
}
