/*
    The browser sandbox (PLAN.md 4.4). A module worker that runs the engine's host
    code for a user's program, so a program that loops forever stops the worker,
    not the page. The page starts it with
    `new Worker(new URL('./sandbox.worker.ts', import.meta.url), { type: 'module' })`
    (sandboxWorker.ts in programController.ts), so Vite bundles this file and its
    imports into their own chunk.

    The worker entry lives here, not in packages/engine, because it is the one
    file that touches the browser's `self`; the protocol itself is the engine's
    (createWorkerHandler). Web and network globals are removed before any program
    code can run, the same list the Node worker removes (sandbox-globals.ts). That
    is hygiene; the isolation the page relies on is the separate worker thread,
    which the page terminates when a run times out.
*/

import { createWorkerHandler } from '@probe/engine/worker-host'
import { removeWebGlobals } from '@probe/engine/sandbox-globals'

removeWebGlobals()

const handle = createWorkerHandler(message => self.postMessage(message))
self.onmessage = (event: MessageEvent<unknown>) => handle(event.data)
