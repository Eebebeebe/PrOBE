import { describe, expect, it } from 'vite-plus/test'
import * as fs from 'fs'
import * as path from 'path'
import { PROTOCOL_VERSION } from '../../packages/engine/src/index'

/*
    The engine imports only @probe/editor/core, or its own files. Anything else
    would pull the editor's rendering into the sandboxed worker (plan section 3).
*/

const ENGINE_SRC = path.resolve(process.cwd(), 'packages/engine/src')

function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) return sourceFiles(full)
        return entry.name.endsWith('.ts') ? [full] : []
    })
}

function importSpecifiers(file: string): string[] {
    const text = fs.readFileSync(file, 'utf8')
    const specs: string[] = []
    for (const match of text.matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\s+['"]([^'"]+)['"]/g)) {
        specs.push(match[1] ?? match[2] ?? '')
    }
    return specs
}

describe('packages/engine', () => {
    it('imports only @probe/editor/core or its own files', () => {
        const allowed = (spec: string) => spec === '@probe/editor/core' || spec.startsWith('.')
        const offending = sourceFiles(ENGINE_SRC).flatMap(file =>
            importSpecifiers(file)
                .filter(spec => !allowed(spec))
                .map(spec => `${path.relative(process.cwd(), file)} imports ${spec}`)
        )
        expect(offending).toEqual([])
    })

    it('speaks worker protocol version 1', () => {
        expect(PROTOCOL_VERSION).toBe(1)
    })
})
