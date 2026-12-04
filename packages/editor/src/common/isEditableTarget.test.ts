import { describe, expect, it } from 'vite-plus/test'
import { isEditableTarget } from './isEditableTarget'

/*
    Element stand-ins. The check is duck-typed so it can run in node, where there
    is no HTMLElement. `inside` names the ancestors a `closest()` call would find;
    a real element matches `closest('[data-probe-dom-ui]')` only when it or one of
    its ancestors carries that attribute, and that is what this fakes.
*/
function fakeElement(opts: {
    tagName: string
    isContentEditable?: boolean
    inDomUi?: boolean
}): EventTarget {
    return {
        tagName: opts.tagName,
        isContentEditable: opts.isContentEditable ?? false,
        closest: (selector: string) =>
            selector === '[data-probe-dom-ui]' && opts.inDomUi ? {} : null,
    } as unknown as EventTarget
}

describe('isEditableTarget', () => {
    it('treats an input as editable', () => {
        expect(isEditableTarget(fakeElement({ tagName: 'INPUT' }))).toBe(true)
    })

    it('treats a textarea as editable', () => {
        expect(isEditableTarget(fakeElement({ tagName: 'TEXTAREA' }))).toBe(true)
    })

    it('matches tag names regardless of case', () => {
        expect(isEditableTarget(fakeElement({ tagName: 'input' }))).toBe(true)
    })

    it('treats a contenteditable element as editable', () => {
        expect(isEditableTarget(fakeElement({ tagName: 'DIV', isContentEditable: true }))).toBe(
            true
        )
    })

    it('treats anything inside a data-probe-dom-ui panel as editable', () => {
        expect(isEditableTarget(fakeElement({ tagName: 'BUTTON', inDomUi: true }))).toBe(true)
        expect(isEditableTarget(fakeElement({ tagName: 'DIV', inDomUi: true }))).toBe(true)
    })

    it('does not treat a plain element as editable', () => {
        expect(isEditableTarget(fakeElement({ tagName: 'DIV' }))).toBe(false)
        expect(isEditableTarget(fakeElement({ tagName: 'CANVAS' }))).toBe(false)
        expect(isEditableTarget(fakeElement({ tagName: 'BODY' }))).toBe(false)
    })

    it('does not treat a button or select as editable', () => {
        expect(isEditableTarget(fakeElement({ tagName: 'BUTTON' }))).toBe(false)
        expect(isEditableTarget(fakeElement({ tagName: 'SELECT' }))).toBe(false)
    })

    it('treats a null target as not editable', () => {
        expect(isEditableTarget(null)).toBe(false)
        expect(isEditableTarget(undefined)).toBe(false)
    })

    it('treats a non-element target such as the window as not editable', () => {
        const windowLike = { addEventListener: () => {} } as unknown as EventTarget
        expect(isEditableTarget(windowLike)).toBe(false)
    })
})
