import { buildParamForm, submitParamForm } from '@probe/engine/param-form'
import type { ParamFormField } from '@probe/engine/param-form'
import type { GuiSpec, ParamTypeRegistry } from '@probe/engine/gui-spec'
import { GuiSpecError } from '@probe/engine/errors'

/*
    The dialog a program's gui() spec is asked through (plan 4.6). The form model
    lives in the engine; this class only draws it. Every label comes in with
    textContent, never innerHTML, so a name from a blueprint cannot inject markup.
*/

export type ParamValues = Record<string, unknown>

export class ParamDialog {
    readonly #types: ParamTypeRegistry
    readonly #label: (type: string, name: string) => string
    #dialog: HTMLDialogElement | undefined
    #form: HTMLFormElement | undefined
    #error: HTMLElement | undefined
    #rows: HTMLElement | undefined
    #spec: GuiSpec | undefined
    #resolve: ((args: ParamValues | null) => void) | undefined

    public constructor(types: ParamTypeRegistry, label: (type: string, name: string) => string) {
        this.#types = types
        this.#label = label
    }

    /**
     * Shows the dialog for `spec`. Resolves to the args object when the user
     * presses OK and the values pass, or to null on Cancel or Escape. Rejects
     * with GuiSpecError when the spec itself is malformed.
     */
    public open(spec: GuiSpec): Promise<ParamValues | null> {
        let fields: ParamFormField[]
        try {
            fields = buildParamForm(spec, this.#types, this.#label)
        } catch (error) {
            return Promise.reject(error)
        }
        // A dialog already open is answered as cancelled before this one replaces it.
        this.#settle(null)

        const { dialog, error, rows } = this.#ensureElements()
        this.#spec = spec
        // Only the rows are replaced; the error line and the buttons stay in the form.
        rows.replaceChildren(...fields.map(field => this.#row(field)))
        error.textContent = ''
        dialog.showModal()
        return new Promise(resolve => {
            this.#resolve = resolve
        })
    }

    #ensureElements(): { dialog: HTMLDialogElement; error: HTMLElement; rows: HTMLElement } {
        if (this.#dialog && this.#form && this.#error && this.#rows) {
            return { dialog: this.#dialog, error: this.#error, rows: this.#rows }
        }

        const dialog = document.createElement('dialog')
        dialog.className = 'param-dialog'
        dialog.setAttribute('data-probe-dom-ui', '')

        const form = document.createElement('form')
        form.className = 'param-dialog-form'
        form.method = 'dialog'

        const rows = document.createElement('div')
        rows.className = 'param-dialog-rows'

        const error = document.createElement('p')
        error.className = 'param-dialog-error'

        const buttons = document.createElement('div')
        buttons.className = 'param-dialog-buttons'

        const cancel = document.createElement('button')
        cancel.type = 'button'
        cancel.textContent = 'Cancel'
        cancel.addEventListener('click', () => this.#settle(null))

        const ok = document.createElement('button')
        ok.type = 'submit'
        ok.textContent = 'OK'

        buttons.append(cancel, ok)
        form.append(rows, error, buttons)
        dialog.appendChild(form)

        form.addEventListener('submit', event => {
            event.preventDefault()
            this.#submit()
        })
        // Escape and the browser's own close both land here. The close event is queued, so a
        // dialog reopened in the meantime is still open and must not be answered as cancelled.
        dialog.addEventListener('close', () => {
            if (!dialog.open) this.#settle(null)
        })

        document.body.appendChild(dialog)
        this.#dialog = dialog
        this.#form = form
        this.#error = error
        this.#rows = rows
        return { dialog, error, rows }
    }

    #row(field: ParamFormField): HTMLElement {
        const row = document.createElement('div')
        row.className = 'param-dialog-row'

        const select = document.createElement('select')
        select.id = `param-${field.name}`
        select.name = field.name
        select.dataset.paramType = field.type

        for (const option of field.options) {
            const element = document.createElement('option')
            element.value = option.value
            element.textContent = option.label
            select.appendChild(element)
        }
        if (field.initial !== undefined) select.value = field.initial

        const label = document.createElement('label')
        label.htmlFor = select.id
        label.textContent = field.name

        row.append(label, select)
        return row
    }

    #submit(): void {
        const spec = this.#spec
        const form = this.#form
        const error = this.#error
        if (!spec || !form || !error) return

        const values: ParamValues = {}
        for (const select of form.querySelectorAll('select')) {
            // A field whose type offers no options has no select value; leaving it out lets fieldsToArgs say so.
            if (select.options.length > 0) values[select.name] = select.value
        }

        try {
            this.#settle(submitParamForm(spec, values, this.#types))
        } catch (caught) {
            if (!(caught instanceof GuiSpecError)) throw caught
            error.textContent = caught.message
        }
    }

    #settle(args: ParamValues | null): void {
        const resolve = this.#resolve
        this.#resolve = undefined
        this.#spec = undefined
        if (this.#dialog?.open) this.#dialog.close()
        resolve?.(args)
    }
}
