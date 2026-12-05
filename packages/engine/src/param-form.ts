import { fieldsToArgs, specToFields, validateSpec } from './gui-spec'
import type { GuiSpec, ParamTypeRegistry } from './gui-spec'

/*
    The DOM-free model behind a program's parameter dialog (plan 3c.3, 4.6).
    The page draws what this returns and hands the user's choices back to
    submitParamForm; neither step touches the DOM.
*/

/** One dropdown entry: the internal name the program receives, and what the page shows. */
export interface ParamFormOption {
    value: string
    label: string
}

export interface ParamFormField {
    name: string
    type: string
    options: ParamFormOption[]
    /** The option selected when the dialog opens: the first one, or undefined when the type offers none. */
    initial: string | undefined
}

/**
 * The fields a dialog draws for a spec. `label` turns an internal name into what
 * the player sees, given the field's type so the lookup knows which data to read.
 * Throws GuiSpecError when the spec is malformed.
 */
export function buildParamForm(
    spec: GuiSpec,
    types: ParamTypeRegistry,
    label: (type: string, name: string) => string
): ParamFormField[] {
    validateSpec(spec, types)
    return specToFields(spec, types).map(({ name, type, options }) => {
        const choices = options.map(value => ({ value, label: label(type, value) }))
        return { name, type, options: choices, initial: choices[0]?.value }
    })
}

/**
 * The arguments for instance(), from the values the dialog collected. A field
 * with no value is left out, so fieldsToArgs reports it as missing; an invalid
 * value throws GuiSpecError as well.
 */
export function submitParamForm(
    spec: GuiSpec,
    values: Record<string, unknown>,
    types: ParamTypeRegistry
): Record<string, unknown> {
    return fieldsToArgs(spec, values, types)
}
