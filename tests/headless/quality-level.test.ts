import { describe, expect, it } from 'vite-plus/test'
import { InvalidQualityError } from '../../packages/editor/src/core/errors'
import FD, { isQuality, qualityLevel } from '../../packages/editor/src/core/factorioData'
import { loadTestData } from '../helpers/load-test-data'

describe('qualityLevel', () => {
    it('resolves normal through legendary to their levels', () => {
        loadTestData()
        expect(qualityLevel('normal')).toBe(0)
        expect(qualityLevel('uncommon')).toBe(1)
        expect(qualityLevel('rare')).toBe(2)
        expect(qualityLevel('epic')).toBe(3)
        expect(qualityLevel('legendary')).toBe(5)
    })

    it('treats an omitted name as normal', () => {
        loadTestData()
        expect(qualityLevel()).toBe(0)
        expect(qualityLevel(undefined)).toBe(0)
    })

    it('throws InvalidQualityError for an unknown name', () => {
        loadTestData()
        expect(() => qualityLevel('mythic')).toThrow(InvalidQualityError)
        expect(() => qualityLevel('')).toThrow(InvalidQualityError)
        expect(() => qualityLevel('Legendary')).toThrow(InvalidQualityError)
        expect(() => qualityLevel('quality-unknown')).toThrow(InvalidQualityError)
    })

    it('exports the game qualities in FD with their levels', () => {
        loadTestData()
        const visible = Object.values(FD.qualities)
            .filter(q => q.hidden !== true)
            .sort((a, b) => a.level - b.level)
            .map(q => [q.name, q.level])
        expect(visible).toEqual([
            ['normal', 0],
            ['uncommon', 1],
            ['rare', 2],
            ['epic', 3],
            ['legendary', 5],
        ])
        expect(FD.qualities['quality-unknown']?.hidden).toBe(true)
    })

    it('isQuality accepts the visible qualities and rejects unknown names', () => {
        loadTestData()
        expect(isQuality('legendary')).toBe(true)
        expect(isQuality('normal')).toBe(true)
        expect(isQuality('mythic')).toBe(false)
        expect(isQuality('quality-unknown')).toBe(false)
    })
})
