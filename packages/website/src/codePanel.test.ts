import { describe, expect, it } from 'vite-plus/test'
import { nameAfterRefresh } from './codePanel'
import { isPlainKeyBound } from './keyBinding'

describe('nameAfterRefresh', () => {
    it('fills an empty box with the first name, as before', () => {
        expect(nameAfterRefresh('', ['a', 'b'], false)).toBe('a')
    })

    it('leaves an empty box empty when the book has no programs', () => {
        expect(nameAfterRefresh('', [], false)).toBe('')
    })

    it('keeps a name that is still in the list', () => {
        expect(nameAfterRefresh('b', ['a', 'b'], false)).toBe('b')
    })

    it('replaces a stale name the panel filled in, when the book has none of that name', () => {
        expect(nameAfterRefresh('old', ['a', 'b'], false)).toBe('a')
    })

    it('empties a stale name when the new book has no programs', () => {
        expect(nameAfterRefresh('old', [], false)).toBe('')
    })

    it('keeps a name the user typed even when it is not in the list', () => {
        expect(nameAfterRefresh('new-name', ['a', 'b'], true)).toBe('new-name')
    })
})

describe('isPlainKeyBound', () => {
    it('is true when an action uses the plain key', () => {
        expect(isPlainKeyBound('KeyC', ['Space', 'KeyC'])).toBe(true)
    })

    it('is false for a modified combo, which does not take the plain key', () => {
        expect(isPlainKeyBound('KeyC', ['Control+KeyC', 'Shift+KeyC'])).toBe(false)
    })

    it('is false when nothing is bound to the key', () => {
        expect(isPlainKeyBound('KeyC', [])).toBe(false)
        expect(isPlainKeyBound('KeyC', ['KeyX', 'ClickL'])).toBe(false)
    })
})
