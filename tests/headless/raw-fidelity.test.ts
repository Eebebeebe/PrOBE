import { beforeAll, describe, expect, it } from 'vite-plus/test'
import * as fs from 'fs'
import * as pako from 'pako'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'
import { Book } from '../../packages/editor/src/core/Book'
import { decode } from '../../packages/editor/src/core/bpString'
import FD from '../../packages/editor/src/core/factorioData'
import { migrateNames } from '../../packages/editor/src/core/nameMigrations'
import { discoverBlueprintFiles } from '../helpers/blueprint-files'
import { loadTestData } from '../helpers/load-test-data'

/*
    Format fidelity (plan 3a.1). A blueprint string is decoded to its raw JSON,
    then read into the model and written back. The raw and the written-back
    JSON should match, ignoring `version`, and every difference is counted by
    category. The counts are a ratchet: each category may only shrink.

    Entities and tiles whose prototype the editor does not know are stripped on
    load by design, so they are removed from the raw side before comparing.
*/

const BASELINE = 'tests/__fixtures__/raw-fidelity-baseline.json'
const BASIC_BUILDER = 'tests/__fixtures__/books/basic-builder.txt'

type Counts = Record<string, number>

const inflate = (str: string): Record<string, unknown> => {
    const bytes = Buffer.from(str.slice(1), 'base64')
    const parsed = JSON.parse(Buffer.from(pako.inflate(bytes)).toString('utf8'))
    migrateNames(parsed)
    return parsed as Record<string, unknown>
}

const isObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Counts each difference between the raw JSON and the JSON written back. Keys
 * are named by what happened to them: dropped, added, or changed. Positions are
 * not counted here - see shiftOf below - because the model re-centres every
 * blueprint, which moves all of its entities by one offset.
 */
function diff(raw: unknown, out: unknown, counts: Counts, key?: string): void {
    const bump = (cat: string) => (counts[cat] = (counts[cat] ?? 0) + 1)
    if (key === 'version') return
    if ((key === 'x' || key === 'y') && typeof raw === 'number' && typeof out === 'number') return

    if (Array.isArray(raw) && Array.isArray(out)) {
        if (raw.length !== out.length) bump(`array-length:${key ?? ''}`)
        for (let i = 0; i < Math.max(raw.length, out.length); i++) {
            diff(raw[i], out[i], counts, key)
        }
        return
    }
    if (isObject(raw) && isObject(out)) {
        for (const k of new Set([...Object.keys(raw), ...Object.keys(out)])) {
            const inRaw = raw[k] !== undefined
            const inOut = out[k] !== undefined
            if (inRaw && !inOut) bump(`dropped:${k}`)
            else if (!inRaw && inOut) {
                if (k === 'direction' && out[k] === 0) bump('default-added:direction')
                else if (k === 'label' && out[k] === 'Blueprint') bump('invented-label')
                else bump(`added:${k}`)
            } else if (inRaw && inOut) diff(raw[k], out[k], counts, k)
        }
        return
    }
    if (raw === out) return
    if (key === 'index') bump('sparse-index')
    else if (key === 'active_index') bump('active_index')
    else bump(`changed:${key ?? ''}`)
}

/** The x and y offset of each entity from its raw position, as a set of distinct offsets. */
function shiftOf(raw: unknown, out: unknown): Set<string> {
    const shifts = new Set<string>()
    const rawEntities = isObject(raw) && Array.isArray(raw.entities) ? raw.entities : []
    const outEntities = isObject(out) && Array.isArray(out.entities) ? out.entities : []
    for (let i = 0; i < Math.min(rawEntities.length, outEntities.length); i++) {
        const r = rawEntities[i] as { position?: { x: number; y: number } }
        const o = outEntities[i] as { position?: { x: number; y: number } }
        if (!r.position || !o.position) continue
        const dx = Math.round((o.position.x - r.position.x) * 1000) / 1000
        const dy = Math.round((o.position.y - r.position.y) * 1000) / 1000
        shifts.add(`${dx},${dy}`)
    }
    return shifts
}

/** Raw JSON with the entities and tiles of unknown prototypes removed, as the loader does. */
function withoutUnknown(raw: Record<string, unknown>): Record<string, unknown> {
    const strip = (bp: Record<string, unknown>): Record<string, unknown> => {
        const entities = (bp.entities as { name: string }[] | undefined)?.filter(
            e => FD.entities[e.name] !== undefined
        )
        const tiles = (bp.tiles as { name: string }[] | undefined)?.filter(
            t => FD.tiles[t.name] !== undefined
        )
        return { ...bp, ...(entities ? { entities } : {}), ...(tiles ? { tiles } : {}) }
    }
    if (isObject(raw.blueprint)) return { blueprint: strip(raw.blueprint) }
    if (isObject(raw.blueprint_book)) return { blueprint_book: stripBook(raw.blueprint_book) }
    return raw
}

function stripBook(book: Record<string, unknown>): Record<string, unknown> {
    const blueprints = (book.blueprints as Record<string, unknown>[] | undefined) ?? []
    return {
        ...book,
        blueprints: blueprints.map(entry => {
            if (isObject(entry.blueprint)) {
                return {
                    ...entry,
                    blueprint: withoutUnknown({ blueprint: entry.blueprint }).blueprint,
                }
            }
            if (isObject(entry.blueprint_book)) {
                return {
                    ...entry,
                    blueprint_book: stripBook(entry.blueprint_book),
                }
            }
            return entry
        }),
    }
}

/** Raw JSON and the JSON written back after the model read it. */
async function roundTrip(str: string): Promise<{ raw: unknown; out: unknown }> {
    const raw = withoutUnknown(inflate(str))
    const model = await decode(str)
    if (model instanceof Book) {
        return { raw: raw.blueprint_book, out: model.serialize() }
    }
    return { raw: raw.blueprint ?? raw, out: model instanceof Blueprint ? model.serialize() : {} }
}

async function measure(): Promise<{ counts: Counts; files: number }> {
    const counts: Counts = {}
    const sources = [
        ...discoverBlueprintFiles().map(f => fs.readFileSync(f.filePath, 'utf8').trim()),
        fs.readFileSync(BASIC_BUILDER, 'utf8').trim(),
    ]
    for (const str of sources) {
        const { raw, out } = await roundTrip(str)
        diff(raw, out, counts)
        const shifts = shiftOf(raw, out)
        if (shifts.size <= 1) counts['uniform-shift'] = (counts['uniform-shift'] ?? 0) + 1
        else counts['non-uniform-shift'] = (counts['non-uniform-shift'] ?? 0) + 1
    }
    return { counts, files: sources.length }
}

beforeAll(() => {
    loadTestData()
})

describe('format fidelity: raw JSON against the model written back', () => {
    it('no category grows past the pinned baseline', async () => {
        const { counts, files } = await measure()
        const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as {
            files: number
            counts: Counts
        }

        expect(files).toBe(baseline.files)
        // uniform-shift counts blueprints that moved as a whole, which is expected; it is not a ratchet.
        for (const [category, count] of Object.entries(counts)) {
            if (category === 'uniform-shift') continue
            expect(count, `${category} grew`).toBeLessThanOrEqual(baseline.counts[category] ?? 0)
        }
        expect(counts['non-uniform-shift'] ?? 0, 'a blueprint moved non-uniformly').toBe(0)
    }, 120_000)
})
