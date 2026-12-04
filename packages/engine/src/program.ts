/**
 * A parametrised program as stored in a book: its source and the version of
 * the protocol it was written for. The code must define `gui` and `instance`.
 */
export interface Program {
    name: string
    code: string
    version: 1
}
