import { beforeAll, describe, expect, it } from 'vite-plus/test'
import {
    Blueprint,
    CollisionError,
    decode,
    InvalidQualityError,
    InvalidRecipeError,
} from '../../packages/editor/src/core/index'
import { EmptyQueryError, serializeError } from '../../packages/engine/src/errors'
import { ScriptBlueprint } from '../../packages/engine/src/script-blueprint'
import { loadTestData } from '../helpers/load-test-data'

/*
    Plan 3c.2: the script-facing blueprint, selection and entity objects. A
    script sees copies, not the core objects, and errors cross as plain data.
*/

beforeAll(() => {
    loadTestData()
})

type Raw = { name: string; x: number; y: number; direction?: number }
const core = (entities: Raw[]): Blueprint =>
    new Blueprint({
        entities: entities.map((e, i) => ({
            entity_number: i + 1,
            name: e.name,
            position: { x: e.x, y: e.y },
            ...(e.direction === undefined ? {} : { direction: e.direction }),
        })),
    } as never)

describe('filter_entity', () => {
    // Built per test: the game data is not loaded until beforeAll has run.
    const fixture = () =>
        new ScriptBlueprint(
            core([
                { name: 'transport-belt', x: 0.5, y: 0.5 },
                { name: 'underground-belt', x: 1.5, y: 0.5 },
                { name: 'assembling-machine-2', x: 4, y: 4 },
                { name: 'wooden-chest', x: 9.5, y: 9.5 },
            ])
        )

    it('the belt alias covers the three belt families', () => {
        expect(fixture().filter_entity('belt').count).toBe(2)
    })

    it('an assembly_machine selects by type', () => {
        const [machine] = fixture().filter_entity('assembly_machine').all()
        expect(machine?.name).toBe('assembling-machine-2')
    })

    it('a prototype name selects that prototype only', () => {
        expect(fixture().filter_entity('wooden-chest').count).toBe(1)
    })

    it('filter returns a new query and leaves the first one as it was', () => {
        const belts = fixture().filter_entity('belt')
        const onlyTransport = belts.filter(e => e.name === 'transport-belt')
        expect(belts.count).toBe(2)
        expect(onlyTransport.count).toBe(1)
    })

    it('first() on an empty query throws a ScriptError that serialises', () => {
        const empty = fixture().filter_entity('steam-engine')
        expect(() => empty.first()).toThrow(EmptyQueryError)
        expect(serializeError(new EmptyQueryError())).toEqual({
            name: 'EmptyQueryError',
            message: 'the query matched no entities',
        })
    })
})

describe('set_recipe', () => {
    it('sets the recipe on every entity in the query', () => {
        const bp = new ScriptBlueprint(core([{ name: 'assembling-machine-2', x: 4, y: 4 }]))
        bp.filter_entity('assembly_machine').set_recipe('electronic-circuit')
        expect(bp.filter_entity('assembly_machine').first().recipe).toBe('electronic-circuit')
    })

    it('throws InvalidRecipeError for a recipe the machine cannot craft', () => {
        const bp = new ScriptBlueprint(core([{ name: 'wooden-chest', x: 0.5, y: 0.5 }]))
        expect(() => bp.filter_entity('wooden-chest').set_recipe('electronic-circuit')).toThrow(
            InvalidRecipeError
        )
    })
})

describe('set_recipe quality', () => {
    // The script API has no recipe-quality getter, so the stored value is read back from the string.
    const stored = async (bp: ScriptBlueprint): Promise<Record<string, unknown> | undefined> => {
        const back = (await decode(await bp.to_string())) as Blueprint
        return back.serialize().entities?.[0] as Record<string, unknown> | undefined
    }
    const machine = () => new ScriptBlueprint(core([{ name: 'assembling-machine-2', x: 4, y: 4 }]))

    it('stores a valid quality and passes the name through unchanged', async () => {
        const bp = machine()
        bp.filter_entity('assembly_machine').set_recipe('electronic-circuit', 'rare')
        const entity = await stored(bp)
        expect(entity).toMatchObject({ recipe: 'electronic-circuit', recipe_quality: 'rare' })
    })

    it('throws InvalidQualityError for an unknown quality name', () => {
        const bp = machine()
        const query = bp.filter_entity('assembly_machine')
        expect(() => query.set_recipe('electronic-circuit', 'legendery')).toThrow(
            InvalidQualityError
        )
    })

    it('throws InvalidQualityError for a hidden quality such as quality-unknown', () => {
        const bp = machine()
        expect(() =>
            bp.filter_entity('assembly_machine').set_recipe('electronic-circuit', 'quality-unknown')
        ).toThrow(InvalidQualityError)
    })

    it('leaves the entity unchanged when the quality is invalid', async () => {
        const bp = machine()
        const query = bp.filter_entity('assembly_machine')
        query.set_recipe('electronic-circuit', 'rare')
        expect(() => query.set_recipe('iron-gear-wheel', 'shiny')).toThrow(InvalidQualityError)
        expect(query.first().recipe).toBe('electronic-circuit')
        expect(await stored(bp)).toMatchObject({
            recipe: 'electronic-circuit',
            recipe_quality: 'rare',
        })
    })

    it('keeps the behaviour of a call without a quality', async () => {
        const bp = machine()
        bp.filter_entity('assembly_machine').set_recipe('electronic-circuit')
        const entity = await stored(bp)
        expect(entity).toMatchObject({ recipe: 'electronic-circuit' })
        expect('recipe_quality' in (entity ?? {})).toBe(false)
    })
})

describe('size, labels and output', () => {
    it('width and height are the core bounds', () => {
        const source = core([
            { name: 'wooden-chest', x: 0.5, y: 0.5 },
            { name: 'wooden-chest', x: 3.5, y: 2.5 },
        ])
        const bp = new ScriptBlueprint(source)
        expect(bp.width).toBe(source.getBounds({ railParity: false }).width)
        expect(bp.height).toBe(source.getBounds({ railParity: false }).height)
    })

    it('keeps the label and description it was given', () => {
        const bp = new ScriptBlueprint()
        bp.label = 'Mall'
        bp.description = 'built by a script'
        expect(bp.label).toBe('Mall')
        expect(bp.description).toBe('built by a script')
    })

    it('to_string gives an importable string with the same entities', async () => {
        const bp = new ScriptBlueprint(core([{ name: 'wooden-chest', x: 0.5, y: 0.5 }]))
        const text = await bp.to_string()
        expect(text.startsWith('0')).toBe(true)
        const back = await decode(text)
        expect(back).toBeInstanceOf(Blueprint)
        expect((back as Blueprint).entities.size).toBe(1)
    })
})

describe('paste', () => {
    const chest = () => core([{ name: 'wooden-chest', x: 0.5, y: 0.5 }])

    it('places the source with its top-left corner at (x, y)', () => {
        const dest = new ScriptBlueprint()
        const source = new ScriptBlueprint(chest())
        const summary = dest.paste(source, 5, 5)
        expect(summary.created).toBe(1)
        expect(dest.filter_entity('wooden-chest').first().position).toEqual({ x: 5.5, y: 5.5 })
    })

    it('leaves the source unchanged', () => {
        const dest = new ScriptBlueprint()
        const source = new ScriptBlueprint(chest())
        dest.paste(source, 0, 0)
        dest.paste(source, 2, 0)
        expect(source.filter_entity('wooden-chest').count).toBe(1)
        expect(dest.filter_entity('wooden-chest').count).toBe(2)
    })

    it('throws CollisionError on a collision with the default choice', () => {
        const dest = new ScriptBlueprint(chest())
        const source = new ScriptBlueprint(chest())
        expect(() => dest.paste(source, 0, 0)).toThrow(CollisionError)
    })

    it('skips the colliding entity when asked', () => {
        const dest = new ScriptBlueprint(chest())
        const source = new ScriptBlueprint(chest())
        const summary = dest.paste(source, 0, 0, { on_conflict: 'skip' })
        expect(summary.created).toBe(0)
        expect(summary.conflicts.length).toBe(1)
    })
})
