/*
    Web and network globals that a program has no use for. The worker removes
    them before any user code runs (see worker-entry.ts). Names that a runtime
    does not define are skipped, so the list can be wider than any one Node
    version. This is hygiene for the Node test transport; it is not isolation.
    WebAssembly and performance are left in place: neither reaches the network.
*/

export const WEB_GLOBALS: readonly string[] = [
    'fetch',
    'Request',
    'Response',
    'Headers',
    'FormData',
    'XMLHttpRequest',
    'WebSocket',
    'EventSource',
    'indexedDB',
    'IDBKeyRange',
    'caches',
    'CacheStorage',
    'BroadcastChannel',
    'MessageChannel',
    'MessagePort',
    'MessageEvent',
    'importScripts',
    'Worker',
    'SharedWorker',
    'navigator',
    'Navigator',
    'Blob',
    'File',
    'crypto',
    'Crypto',
    'CryptoKey',
    'SubtleCrypto',
    'CompressionStream',
    'DecompressionStream',
]

export interface WebGlobalRemoval {
    /** Names whose property was deleted. */
    deleted: string[]
    /** Names that could not be deleted (not configurable) but were set to undefined. */
    blanked: string[]
    /** Names that still hold a value afterwards. Nothing is claimed for these. */
    kept: string[]
}

/**
 * Deletes each name in WEB_GLOBALS from `target`. A non-configurable property
 * cannot be deleted, so it is set to undefined when it is writable; if that also
 * fails it is reported as kept.
 */
export function removeWebGlobals(
    target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>
): WebGlobalRemoval {
    const result: WebGlobalRemoval = { deleted: [], blanked: [], kept: [] }
    for (const name of WEB_GLOBALS) {
        if (!Object.prototype.hasOwnProperty.call(target, name)) continue
        Reflect.deleteProperty(target, name)
        if (!Object.prototype.hasOwnProperty.call(target, name)) {
            result.deleted.push(name)
            continue
        }
        try {
            target[name] = undefined
        } catch {
            // A read-only, non-configurable property: nothing more can be done here.
        }
        if (target[name] === undefined) result.blanked.push(name)
        else result.kept.push(name)
    }
    return result
}
