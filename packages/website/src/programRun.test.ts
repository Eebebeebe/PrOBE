import { describe, expect, it } from 'vite-plus/test'
import { errorMessage, loadNotice, toRunArgs } from './programRun'

describe('toRunArgs', () => {
    it('answers undefined for a cancelled dialog, so nothing runs', () => {
        expect(toRunArgs(null)).toBeUndefined()
    })

    it('passes the dialog values on as the run arguments, as a copy', () => {
        const values = { belt_type: 'fast-transport-belt', recipe: 'electronic-circuit' }
        const args = toRunArgs(values)
        expect(args).toEqual(values)
        expect(args).not.toBe(values)
    })

    it('keeps an empty answer as an empty object rather than treating it as cancel', () => {
        expect(toRunArgs({})).toEqual({})
    })
})

describe('errorMessage', () => {
    it('shows the message of an Error, without its name', () => {
        const error = new RangeError('the result holds 11 entities, over the 10 limit')
        expect(errorMessage(error)).toBe('the result holds 11 entities, over the 10 limit')
    })

    it('shows a thrown non-Error as its text', () => {
        expect(errorMessage('plain text')).toBe('plain text')
        expect(errorMessage(42)).toBe('42')
    })

    it('keeps markup-looking text as plain text, to be set with textContent', () => {
        expect(errorMessage(new Error('<img src=x onerror=alert(1)>'))).toBe(
            '<img src=x onerror=alert(1)>'
        )
    })
})

describe('loadNotice', () => {
    it('says a program in sync with its backup is in sync', () => {
        expect(loadNotice('in-sync', [])).toBe('Status: in sync with the backup in the book.')
    })

    it('says an edited program was edited in game', () => {
        expect(loadNotice('edited-in-game', ['the comments differ'])).toBe(
            'Status: edited in game, so the comments differ from the backup. Warnings: the comments differ.'
        )
    })

    it('says a program with no backup was read from the comments', () => {
        expect(loadNotice('from-world', [])).toBe(
            'Status: no backup in the book, read from the comments.'
        )
    })

    it('joins several warnings with semicolons', () => {
        expect(loadNotice('from-world', ['one', 'two'])).toBe(
            'Status: no backup in the book, read from the comments. Warnings: one; two.'
        )
    })
})
