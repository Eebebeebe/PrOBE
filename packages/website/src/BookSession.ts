import { Blueprint, Book, encode } from '@probe/editor'

/**
 * The blueprint the website has open, and the book it was taken from when there
 * is one. A bare blueprint leaves `book` undefined.
 */
export class BookSession {
    private loadedBlueprint: Blueprint | undefined
    private loadedBook: Book | undefined

    /** The blueprint on screen. Throws until something has been loaded. */
    get blueprint(): Blueprint {
        if (this.loadedBlueprint === undefined) throw new Error('No blueprint loaded')
        return this.loadedBlueprint
    }

    /** The book the blueprint belongs to, or undefined for a bare blueprint. */
    get book(): Book | undefined {
        return this.loadedBook
    }

    /**
     * What a copy encodes: the book when one is loaded, otherwise the blueprint.
     * Pass it to `encode` to get the blueprint string.
     */
    get encodable(): Blueprint | Book {
        return this.loadedBook ?? this.blueprint
    }

    /**
     * Replaces whatever was loaded. A book opens the blueprint at `index`, or the
     * book's own active one when `index` is undefined. Only the model changes here;
     * pushing it to the editor is the caller's job.
     */
    load(bpOrBook: Blueprint | Book, index?: number): void {
        if (bpOrBook instanceof Book) {
            this.loadedBook = bpOrBook
            this.loadedBlueprint = bpOrBook.selectBlueprint(index)
        } else {
            this.loadedBook = undefined
            this.loadedBlueprint = bpOrBook
        }
    }

    /**
     * Opens the blueprint at `index` within the loaded book, keeping the book.
     * Throws 'No book loaded' for a bare blueprint.
     */
    selectBlueprint(index: number): Blueprint {
        if (!this.loadedBook) throw new Error('No book loaded')
        this.loadedBlueprint = this.loadedBook.selectBlueprint(index)
        return this.loadedBlueprint
    }

    /** The blueprint string for the current selection. */
    encodeCurrent(): Promise<string> {
        return encode(this.encodable)
    }
}
