import { describe, expect, it } from 'vite-plus/test'
import { Blueprint } from '../../packages/editor/src/core/Blueprint'

/*
    Plan 3a.5: fields the model does not read are written back unchanged.
    `parameters` (blueprint parameters) and `stock_connections` (train stock)
    are two of them, so a blueprint carrying either must come out the same.
*/

const parameters = {
    parameters: [
        { name: 'count', type: 'number', default: 4 },
        { name: 'item', type: 'item', default: 'iron-plate' },
    ],
}
const stock = { stock_connections: [{ stock: 1, direction: 0, positions: [[0, 0]] }] }

describe('fields the model does not read pass through', () => {
    it('keeps blueprint parameters', () => {
        const bp = new Blueprint({ entities: [], ...parameters } as never)
        expect(JSON.parse(JSON.stringify(bp.serialize())).parameters).toEqual(parameters.parameters)
    })

    it('keeps stock_connections', () => {
        const bp = new Blueprint({ entities: [], ...stock } as never)
        expect(JSON.parse(JSON.stringify(bp.serialize())).stock_connections).toEqual(
            stock.stock_connections
        )
    })

    it('keeps both through a second round trip', () => {
        const once = new Blueprint({ entities: [], ...parameters, ...stock } as never).serialize()
        const twice = new Blueprint(JSON.parse(JSON.stringify(once)) as never).serialize()
        const json = (v: unknown) => JSON.parse(JSON.stringify(v))
        expect(json(twice).parameters).toEqual(parameters.parameters)
        expect(json(twice).stock_connections).toEqual(stock.stock_connections)
    })
})
