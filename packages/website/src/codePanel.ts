import type { CodeEditorHandle } from './codePanelEditor'
import { loadNotice, type ProgramStatus } from './programRun'

/*
    A right-side drawer holding a text editor for a program's source (PLAN.md 4.5).

    The drawer and its header are plain DOM and are built when the panel is
    constructed. The CodeMirror editor is only created on the first open(), through
    a dynamic import() of ./codePanelEditor, so its code is a lazy chunk.

    Every string the panel draws is set with textContent. The drawer carries
    data-probe-dom-ui, which makes the editor's keyboard handling ignore keys typed
    inside it (isEditableTarget), so typing never drives the canvas.
*/

/*
    What the store bar does with the book (PLAN.md 4.8). The panel does not know about
    books: index.ts passes these in, and they reject with a message when there is no
    book or the program cannot be stored or read.
*/
export interface CodeStoreActions {
    /** The names of the programs stored in the loaded book. */
    programNames: () => Promise<string[]>
    /** Stores `code` as the program `name` in the book. */
    save: (name: string, code: string) => Promise<void>
    /** The source of the program `name` in the book, with the status and warnings it was read with. */
    load: (name: string) => Promise<{ code: string; status: ProgramStatus; warnings: string[] }>
    /** Runs the program `name` stored in the book: asks its questions, then shows the result. */
    run: (name: string) => Promise<void>
}

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
}

/**
 * The name box's value once the book's program names are read again. The box keeps its
 * value when that is one of `names`, and also when the user typed it (they may be typing
 * a new name). Otherwise it becomes the first name, or empty when the book has none. An
 * empty box gets the first name, as it always did.
 */
export function nameAfterRefresh(
    current: string,
    names: readonly string[],
    typedByUser: boolean
): string {
    if (current !== '' && (typedByUser || names.includes(current))) return current
    return names[0] ?? ''
}

export class CodePanel {
    readonly #root: HTMLElement
    readonly #body: HTMLElement
    readonly #actions: CodeStoreActions | undefined
    readonly #nameInput: HTMLInputElement | undefined
    readonly #names: HTMLDataListElement | undefined
    readonly #status: HTMLElement | undefined
    #text = ''
    /** Whether the name box holds something the user typed, rather than a name the panel filled in. */
    #nameTyped = false
    #editor: CodeEditorHandle | undefined
    #editorReady: Promise<CodeEditorHandle> | undefined

    public constructor(actions?: CodeStoreActions) {
        this.#actions = actions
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

        if (actions !== undefined) {
            const store = document.createElement('div')
            store.className = 'code-panel-store'

            const nameInput = document.createElement('input')
            nameInput.type = 'text'
            nameInput.className = 'code-panel-name'
            nameInput.placeholder = 'Program name'
            nameInput.setAttribute('aria-label', 'Program name')
            const names = document.createElement('datalist')
            names.id = 'code-panel-names'
            nameInput.setAttribute('list', names.id)
            nameInput.addEventListener('input', () => {
                this.#nameTyped = true
            })

            const saveButton = document.createElement('button')
            saveButton.type = 'button'
            saveButton.textContent = 'Save code'
            saveButton.addEventListener('click', () => void this.#save())

            const loadButton = document.createElement('button')
            loadButton.type = 'button'
            loadButton.textContent = 'Load code'
            loadButton.addEventListener('click', () => void this.#load())

            const runButton = document.createElement('button')
            runButton.type = 'button'
            runButton.textContent = 'Run program'
            runButton.addEventListener('click', () => void this.#run())

            const status = document.createElement('p')
            status.className = 'code-panel-status'
            status.setAttribute('role', 'status')

            store.append(nameInput, saveButton, loadButton, runButton, names)
            root.insertBefore(store, body)
            root.insertBefore(status, body)
            this.#nameInput = nameInput
            this.#names = names
            this.#status = status
        }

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
        await this.#refreshNames()
    }

    /** Refills the program name list from the book. Names are set with textContent. */
    async #refreshNames(): Promise<void> {
        if (
            this.#actions === undefined ||
            this.#names === undefined ||
            this.#nameInput === undefined
        )
            return
        try {
            const names = await this.#actions.programNames()
            this.#names.replaceChildren(
                ...names.map(name => {
                    const option = document.createElement('option')
                    option.value = name
                    return option
                })
            )
            const current = this.#nameInput.value
            const next = nameAfterRefresh(current, names, this.#nameTyped)
            if (next !== current) {
                this.#nameInput.value = next
                // The panel filled this in, so it is no longer the user's own typing.
                this.#nameTyped = false
            }
        } catch (error) {
            this.#show(`Could not read the program names: ${messageOf(error)}`)
        }
    }

    #show(message: string): void {
        if (this.#status !== undefined) this.#status.textContent = message
    }

    async #save(): Promise<void> {
        if (this.#actions === undefined || this.#nameInput === undefined) return
        const name = this.#nameInput.value.trim()
        if (name === '') {
            this.#show('Type a program name first.')
            return
        }
        try {
            await this.#actions.save(name, this.getText())
            this.#show(`Saved "${name}" to the book.`)
            await this.#refreshNames()
        } catch (error) {
            this.#show(`Could not save: ${messageOf(error)}`)
        }
    }

    /** Runs the stored program with the name in the box. The result appears in the result box. */
    async #run(): Promise<void> {
        if (this.#actions === undefined || this.#nameInput === undefined) return
        const name = this.#nameInput.value.trim()
        if (name === '') {
            this.#show('Type a program name first.')
            return
        }
        this.#show(`Running "${name}"...`)
        try {
            await this.#actions.run(name)
            this.#show(`Ran "${name}". The result is in the program result box.`)
        } catch (error) {
            this.#show(`Could not run: ${messageOf(error)}`)
        }
    }

    async #load(): Promise<void> {
        if (this.#actions === undefined || this.#nameInput === undefined) return
        const name = this.#nameInput.value.trim()
        if (name === '') {
            this.#show('Type a program name first.')
            return
        }
        try {
            const loaded = await this.#actions.load(name)
            await this.open(loaded.code)
            const notice = loadNotice(loaded.status, loaded.warnings)
            this.#show(`Loaded "${name}" from the book. ${notice}`)
        } catch (error) {
            this.#show(`Could not load: ${messageOf(error)}`)
        }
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

function ensurePanel(actions?: CodeStoreActions): CodePanel {
    panel ??= new CodePanel(actions)
    return panel
}

/**
 * Opens the drawer with `text`, creating the panel and its editor on first use. `actions`
 * only matters on that first use: it adds the store bar (PLAN 4.8).
 */
export function openCodePanel(text: string, actions?: CodeStoreActions): Promise<void> {
    return ensurePanel(actions).open(text)
}

/** The text in the drawer's editor, or undefined when the drawer was never opened. */
export function codePanelText(): string | undefined {
    return panel?.getText()
}

/** Hides the drawer, or does nothing if it was never opened. */
export function closeCodePanel(): void {
    panel?.close()
}

/** The C key: opens the drawer on the current text, or closes it when open. */
export function toggleCodePanel(actions?: CodeStoreActions): Promise<void> | undefined {
    const target = ensurePanel(actions)
    if (target.isOpen) {
        target.close()
        return undefined
    }
    return target.open(target.getText())
}
