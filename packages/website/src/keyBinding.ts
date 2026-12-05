/*
    Which keys the editor's own keybinds use (DOM-free, so the vitest project can reach it).
    index.ts reads the combos of every registered action, whether it keeps the default or
    a keybind the user stored, and asks here whether a plain key is already taken.
*/

/**
 * Whether a bound action uses the plain key `code`, with no modifiers. `combos` are the
 * editor's keyCombo strings, such as 'KeyC' or 'Control+KeyC'; only an exact match counts,
 * so a modified combo does not take the plain key.
 */
export function isPlainKeyBound(code: string, combos: Iterable<string>): boolean {
    for (const combo of combos) {
        if (combo === code) return true
    }
    return false
}
