import { describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import { Book } from '../../packages/editor/src/core/Book'

/*
    Plan 3a.4: a blueprint with no label is written with no label. 'Blueprint'
    is a display name only and must never reach the written JSON.
*/

/* What the game reads is the JSON, where an undefined key is absent. */
const written = (bp: Blueprint) => JSON.parse(JSON.stringify(bp.serialize()))

describe('labels stay absent when the input had none', () => {
    it('writes no label key for a new unlabelled blueprint', () => {
        const out = written(new Blueprint({ entities: [] } as never))
        expect('label' in out).toBe(false)
    })

    it('shows Blueprint as the display name without storing it', () => {
        const bp = new Blueprint({ entities: [] } as never)
        expect(bp.name).toBe('Blueprint')
        expect(bp.label).toBeUndefined()
        expect('label' in written(bp)).toBe(false)
    })

    it('drops an empty label on export, as the game does', () => {
        const bp = new Blueprint({ entities: [], label: '' } as never)
        expect(bp.label).toBeUndefined()
        expect('label' in written(bp)).toBe(false)
    })

    it('keeps a label that was given', () => {
        const bp = new Blueprint({ entities: [], label: 'Mall' } as never)
        expect(written(bp).label).toBe('Mall')
    })

    it('leaves an unlabelled blueprint inside a book unlabelled', () => {
        const book = new Book({
            item: 'blueprint-book',
            blueprints: [{ index: 0, blueprint: { item: 'blueprint', entities: [] } }],
            active_index: 0,
        } as never)
        const entry = JSON.parse(JSON.stringify(book.serialize())).blueprints[0].blueprint
        expect(entry).toBeDefined()
        expect('label' in entry).toBe(false)
    })
})
