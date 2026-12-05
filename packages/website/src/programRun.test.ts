import { describe, expect, it } from 'vite-plus/test'
import { errorMessage, toRunArgs } from './programRun'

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
