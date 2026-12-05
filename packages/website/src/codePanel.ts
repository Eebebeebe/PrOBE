import type { CodeEditorHandle } from './codePanelEditor'

/*
    A right-side drawer holding a text editor for a program's source (PLAN.md 4.5).

    The drawer and its header are plain DOM and are built when the panel is
    constructed. The CodeMirror editor is only created on the first open(), through
    a dynamic import() of ./codePanelEditor, so its code is a lazy chunk.

    Every string the panel draws is set with textContent. The drawer carries
    data-probe-dom-ui, which makes the editor's keyboard handling ignore keys typed
    inside it (isEditableTarget), so typing never drives the canvas.
*/

export class CodePanel {
    readonly #root: HTMLElement
    readonly #body: HTMLElement
    #text = ''
    #editor: CodeEditorHandle | undefined
    #editorReady: Promise<CodeEditorHandle> | undefined

    public constructor() {
        const root = document.createElement('div')
        root.className = 'code-panel'
        root.setAttribute('data-probe-dom-ui', '')
        root.hidden = true

        const header = document.createElement('div')
        header.className = 'code-panel-header'

        const title = document.createElement('span')
        title.className = 'code-panel-title'
        title.textContent = 'Code'

        const closeButton = document.createElement('button')
        closeButton.type = 'button'
        closeButton.className = 'code-panel-close'
        closeButton.textContent = 'Close'
        closeButton.addEventListener('click', () => this.close())

        header.append(title, closeButton)

        const body = document.createElement('div')
        body.className = 'code-panel-body'

        root.append(header, body)

        // Only reached while focus is inside the drawer: the editor's own window
        // listeners ignore keys aimed at a data-probe-dom-ui panel.
        root.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.preventDefault()
                this.close()
            }
        })

        document.body.appendChild(root)
        this.#root = root
        this.#body = body
    }

    public get isOpen(): boolean {
        return !this.#root.hidden
    }

    /**
     * Shows the drawer with `text` in it. The first call creates the CodeMirror
     * editor; later calls replace the text. Resolves once the editor is showing.
     */
    public async open(text: string): Promise<void> {
        this.#root.hidden = false
        // The latest request wins even when several open() calls wait on the same load:
        // each call records its text now, and every call shows whatever was asked for last.
        this.#text = text
        this.#editorReady ??= import('./codePanelEditor').then(({ createCodeEditor }) =>
            createCodeEditor(this.#body, text)
        )
        const editor = await this.#editorReady
        this.#editor = editor
        if (editor.getText() !== this.#text) editor.setText(this.#text)
        if (this.isOpen) editor.focus()
    }

    /** Hides the drawer. The text stays in the editor for the next open(). */
    public close(): void {
        if (this.#root.contains(document.activeElement)) {
            ;(document.activeElement as HTMLElement).blur()
        }
        this.#root.hidden = true
    }

    /** The text currently in the editor, or the text last passed to open() before it loaded. */
    public getText(): string {
        return this.#editor?.getText() ?? this.#text
    }
}

/*
    The one panel the page uses. index.ts reaches these through a dynamic import, so
    the panel, its DOM and the CodeMirror chunk are all loaded on first use and the
    startup bundle carries only the few lines that call them.
*/
let panel: CodePanel | undefined

function ensurePanel(): CodePanel {
    panel ??= new CodePanel()
    return panel
}

/** Opens the drawer with `text`, creating the panel and its editor on first use. */
export function openCodePanel(text: string): Promise<void> {
    return ensurePanel().open(text)
}

/** Hides the drawer, or does nothing if it was never opened. */
export function closeCodePanel(): void {
    panel?.close()
}

/** The C key: opens the drawer on the current text, or closes it when open. */
export function toggleCodePanel(): Promise<void> | undefined {
    const target = ensurePanel()
    if (target.isOpen) {
        target.close()
        return undefined
    }
    return target.open(target.getText())
}
