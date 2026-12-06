import { describe, expect, it } from 'vite-plus/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/*
    Pins the game's answers from tools/oracle/fixtures/text-limits-gaps.json (PLAN.md 3c.0).
    A blueprint with no entities loses its description on import; the label stays. Every
    other gap case comes back exact. The code store always writes combinators, so the
    entity-free loss does not reach #code.
*/

interface GapResult {
    name: string
    verdict: 'exact' | 'differs'
    observed: Record<string, unknown>
    expected: Record<string, unknown>
}

const fixture = JSON.parse(
    readFileSync(
        join(__dirname, '..', '..', 'tools', 'oracle', 'fixtures', 'text-limits-gaps.json'),
        'utf8'
    )
) as { results: GapResult[] }

const byName = (name: string): GapResult => {
    const found = fixture.results.find(r => r.name === name)
    if (found === undefined) throw new Error(`no fixture case ${name}`)
    return found
}

describe('3c.0 gap cases from the game', () => {
    it('an entity-free blueprint keeps its label but loses its description', () => {
        const result = byName('entity-free-blueprint')
        expect(result.verdict).toBe('differs')
        expect(result.observed).toEqual({ label: 'entity-free label', entityCount: 0 })
        expect(result.observed).not.toHaveProperty('description')
    })

    it('the 10-character control comes back exactly', () => {
        expect(byName('control-10-chars')).toMatchObject({
            verdict: 'exact',
            observed: { description: '0123456789' },
        })
    })

    it('a literal ]==] survives in a description and in a combinator comment', () => {
        expect(byName('long-bracket-closer-description').verdict).toBe('exact')
        expect(byName('long-bracket-closer-player-description').verdict).toBe('exact')
    })
})
