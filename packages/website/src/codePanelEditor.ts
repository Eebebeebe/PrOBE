import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers } from '@codemirror/view'

/*
    The CodeMirror half of the code panel (PLAN.md 4.5). This module is only ever
    reached through a dynamic import() from codePanel.ts, so the CodeMirror packages
    land in a lazy chunk and stay out of the startup bundle.
*/

export interface CodeEditorHandle {
    getText: () => string
    setText: (text: string) => void
    focus: () => void
    destroy: () => void
}

export function createCodeEditor(parent: HTMLElement, text: string): CodeEditorHandle {
    const view = new EditorView({
        parent,
        state: EditorState.create({
            doc: text,
            extensions: [lineNumbers(), history(), keymap.of([...defaultKeymap, ...historyKeymap])],
        }),
    })
    return {
        getText: () => view.state.doc.toString(),
        setText: (next: string) => {
            view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } })
        },
        focus: () => view.focus(),
        destroy: () => view.destroy(),
    }
}
