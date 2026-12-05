import { execFileSync } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { describe, expect, it } from 'vite-plus/test'

/*
    Plan 4.4: a production build emits the sandbox worker as its own module chunk,
    and the page refers to that chunk by name. The build takes a few seconds, so
    it runs here rather than only in Playwright. It writes packages/website/dist,
    which is build output.
*/

const WEBSITE = path.resolve(process.cwd(), 'packages/website')
const DIST = path.join(WEBSITE, 'dist')

describe('website production build', () => {
    it('emits the sandbox worker as a module chunk the page loads by URL', () => {
        execFileSync('npx', ['vite', 'build'], { cwd: WEBSITE, stdio: 'pipe', timeout: 150_000 })

        const assets = fs.readdirSync(path.join(DIST, 'assets'))
        const workers = assets.filter(name => /^sandbox\.worker-.*\.js$/.test(name))
        expect(workers).toHaveLength(1)

        const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf-8')
        expect(html).toMatch(/<script type="module"[^>]*src="\/assets\/index-[^"]+\.js"/)

        const owner = assets
            .filter(name => name.endsWith('.js'))
            .find(name =>
                fs.readFileSync(path.join(DIST, 'assets', name), 'utf-8').includes(workers[0] ?? '')
            )
        expect(owner).toBeDefined()
    }, 180_000)
})
