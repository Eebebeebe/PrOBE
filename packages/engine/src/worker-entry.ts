/*
    SECURITY NOTE. The Node worker thread is a TEST TRANSPORT, not a security
    boundary. The web and network globals are removed below (sandbox-globals.ts),
    and outgoing messages are checked against protocol v1, but a program can still
    reach Node built-ins through `process` (for example process.mainModule, fs or
    child_process), and the worker shares the Node process. Do not use it for
    untrusted books. The browser worker is the real boundary (PLAN.md 4.4); see
    packages/website/src/sandbox.worker.ts.
*/

import { parentPort } from 'worker_threads'
import { createWorkerHandler } from './worker-host'
import { removeWebGlobals } from './sandbox-globals'

/*
    The worker's side of protocol v1 (plan section 3), run in a Node worker thread
    so the page can stop a program that loops forever. The protocol itself is in
    worker-host.ts, shared with the browser worker.
*/

// Runs before any user code can. The tests check that no name in WEB_GLOBALS is
// still defined inside the worker.
removeWebGlobals()

const port = parentPort
if (port === null) throw new Error('worker-entry must run in a worker thread')

port.on(
    'message',
    createWorkerHandler(message => port.postMessage(message))
)
