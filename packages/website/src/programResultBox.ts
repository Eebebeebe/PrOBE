import { errorMessage } from './programRun'

/*
    The box a program run's answer appears in (PLAN.md 4.7). It holds the blueprint
    string, or the message of the error that stopped the run, and three buttons:
    Copy, Open in editor and Add to book. Every string is set with textContent or
    the textarea's value, never innerHTML, and the box carries data-probe-dom-ui so
    the editor's keyboard handling ignores keys typed in it.
*/

export interface ProgramResultHandlers {
    /** Loads the blueprint string into the editor, as the import path does. */
    openInEditor: (text: string) => Promise<void>
    /** Adds the blueprint string to the loaded book. Only called while a book is loaded. */
    addToBook: (text: string) => Promise<void>
    /** Whether a book is loaded, so Add to book can be enabled. */
    hasBook: () => boolean
}

export class ProgramResultBox {
    readonly #root: HTMLElement
    readonly #status: HTMLElement
    readonly #output: HTMLTextAreaElement
    readonly #copy: HTMLButtonElement
    readonly #open: HTMLButtonElement
    readonly #add: HTMLButtonElement
    readonly #handlers: ProgramResultHandlers
    #text: string | undefined

    public constructor(handlers: ProgramResultHandlers) {
        this.#handlers = handlers

        const root = document.createElement('div')
        root.className = 'program-result'
        root.setAttribute('data-probe-dom-ui', '')
        root.hidden = true

        const title = document.createElement('div')
        title.className = 'program-result-title'
        title.textContent = 'Program result'

        const status = document.createElement('p')
        status.className = 'program-result-status'
        status.setAttribute('role', 'status')

        const output = document.createElement('textarea')
        output.className = 'program-result-output'
        output.readOnly = true
        output.rows = 4

        const buttons = document.createElement('div')
        buttons.className = 'program-result-buttons'

        const copy = this.#button('Copy', () => void this.#copyText())
        const open = this.#button('Open in editor', () => void this.#openText())
        const add = this.#button('Add to book', () => void this.#addText())
        const close = this.#button('Close', () => this.close())
        buttons.append(copy, open, add, close)

        root.append(title, status, output, buttons)
        document.body.appendChild(root)

        this.#root = root
        this.#status = status
        this.#output = output
        this.#copy = copy
        this.#open = open
        this.#add = add
    }

    public get isOpen(): boolean {
        return !this.#root.hidden
    }

    /** Shows a blueprint string the run built. */
    public showResult(text: string, entityCount: number): void {
        this.#text = text
        this.#output.value = text
        this.#output.hidden = false
        this.#status.textContent = `Built ${entityCount} entities.`
        this.#setEnabled(true)
        this.#add.disabled = !this.#handlers.hasBook()
        this.#root.hidden = false
    }

    /** Shows the message of an error that stopped the run. No result, so the buttons that act on one are disabled. */
    public showError(message: string): void {
        this.#text = undefined
        this.#output.value = ''
        this.#output.hidden = true
        this.#status.textContent = message
        this.#setEnabled(false)
        this.#root.hidden = false
    }

    public close(): void {
        if (this.#root.contains(document.activeElement)) {
            ;(document.activeElement as HTMLElement).blur()
        }
        this.#root.hidden = true
    }

    #button(label: string, onClick: () => void): HTMLButtonElement {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = label
        button.addEventListener('click', onClick)
        return button
    }

    #setEnabled(enabled: boolean): void {
        this.#copy.disabled = !enabled
        this.#open.disabled = !enabled
        this.#add.disabled = !enabled || !this.#handlers.hasBook()
    }

    async #copyText(): Promise<void> {
        if (this.#text === undefined) return
        try {
            await navigator.clipboard.writeText(this.#text)
            this.#status.textContent = 'Blueprint string copied to clipboard.'
        } catch {
            this.#output.focus()
            this.#output.select()
            this.#status.textContent =
                'Copying failed. The text is selected; copy it with Ctrl+C or Cmd+C.'
        }
    }

    async #openText(): Promise<void> {
        if (this.#text === undefined) return
        try {
            await this.#handlers.openInEditor(this.#text)
            this.#status.textContent = 'Opened in the editor.'
        } catch (error) {
            this.#status.textContent = `Could not open in the editor: ${errorMessage(error)}`
        }
    }

    async #addText(): Promise<void> {
        if (this.#text === undefined) return
        if (!this.#handlers.hasBook()) {
            this.#add.disabled = true
            return
        }
        try {
            await this.#handlers.addToBook(this.#text)
            this.#status.textContent = 'Added to the book.'
        } catch (error) {
            this.#status.textContent = `Could not add to the book: ${errorMessage(error)}`
        }
    }
}
