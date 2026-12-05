import { describe, expect, it } from 'vite-plus/test'
import { InvalidQualityError } from '../../packages/editor/src/core/errors'
import { qualityLevel } from '../../packages/editor/src/core/factorioData'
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
})
