import { describe, expect, it } from 'vite-plus/test'
import * as fs from 'fs'
import * as path from 'path'

/*
    Plan step 4.4. The production host (Cloudflare Pages style) serves
    packages/website/public/_headers as-is, so its Content-Security-Policy is
    what a browser enforces on a deployed build. A worker from a blob: URL
    needs `blob:` in worker-src, and a worker bundled as a same-origin file
    needs `'self'` there too. This test parses the file and pins the two
    directives that govern workers and scripts.
*/

const headersPath = path.resolve(process.cwd(), 'packages/website/public/_headers')

/** Returns the directives of the Content-Security-Policy header, keyed by name. */
function parseCsp(text: string): Map<string, string> {
    const lines = text.split(/\r?\n/)
    const cspLines = lines.filter(line => /^\s*Content-Security-Policy:/i.test(line))
    expect(cspLines).toHaveLength(1)
    const value = (cspLines[0] ?? '').replace(/^\s*Content-Security-Policy:\s*/i, '')
    const directives = new Map<string, string>()
    for (const raw of value.split(';')) {
        const [name = '', ...sources] = raw.trim().split(/\s+/)
        if (name === '') continue
        directives.set(name, sources.join(' '))
    }
    return directives
}

describe('public/_headers Content-Security-Policy', () => {
    const csp = parseCsp(fs.readFileSync(headersPath, 'utf-8'))

    it('allows workers from the same origin and from blob: URLs', () => {
        expect(csp.get('worker-src')).toBe("'self' blob:")
    })

    it('keeps script-src at self with inline and eval (unchanged by 4.4)', () => {
        expect(csp.get('script-src')).toBe("'self' 'unsafe-inline' 'unsafe-eval'")
    })
})
