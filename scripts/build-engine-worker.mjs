// Bundles packages/engine/src/worker-entry.ts into one ES module that a Node
// worker thread can load. The output is generated; it is not committed.
import { build } from 'vite'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

await build({
    root,
    configFile: false,
    logLevel: 'warn',
    build: {
        ssr: path.join(root, 'packages/engine/src/worker-entry.ts'),
        outDir: path.join(root, 'packages/engine/dist'),
        emptyOutDir: true,
        minify: false,
        target: 'node22',
        rollupOptions: {
            output: { format: 'es', entryFileNames: 'worker-entry.mjs' },
        },
    },
})
