/*
    Plan 3c.6: does the game hand back the #code program that writeProgram
    stored, unchanged? The editor side is tests/headless/code-store-book.test.ts,
    which writes the book string this probe reads (CODE_STORE_BOOK_OUT).

    The game imports the string with LuaItemStack.import_stack and exports it
    with export_stack. The mod writes the export to a file and nothing else,
    so the check runs in Node: the export is decoded with zlib, the input file
    is decoded the same way, and the two are compared. The #code chunk format is
    the one in packages/engine/src/chunk-codec.ts (`//#probe i/n` header, at
    most 400 UTF-8 bytes per chunk). The header check and the reassembly are
    reproduced here in plain JS, because the engine decoder is TypeScript. The
    full decodeProgram check runs in tests/headless/code-store-game-import.test.ts
    against the fixture this probe writes.

    Checks (each must hold for the verdict "unchanged"):
      - the game accepts the string (import_stack returns 0) and the stack is a book
      - the #code book, its program blueprint and the top-level label survive
      - the entity count of the program blueprint is kept
      - the constant-combinator count is kept, and every description chunk is
        byte-identical to the file's (compared as UTF-8 buffers)
      - the first combinator's tags are preserved (deep equal to the file's)
      - every chunk carries a header, the indices are exactly 1..n, and each
        chunk is within 400 bytes
      - the reassembled program equals the file's backup code and its sha256

    Measured on the binary named in the fixture. The verdict is "unchanged" only
    if every check holds; otherwise the checks are recorded as they came out.

    Usage:
        node tools/oracle/probe-code-store-import.mjs --book <file>
        node tools/oracle/probe-code-store-import.mjs --book <file> --write-fixture

    FACTORIO_BIN defaults to the same path as probe-quality.mjs. Refuses to run
    while a Factorio process is open (the game and the oracle share the user's
    data directory only through the isolated config, but the rule is to never
    run the exporter beside the GUI).
*/
import { inflateSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const BIN =
    process.env.FACTORIO_BIN ??
    (process.platform === 'linux'
        ? `${process.env.HOME}/.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common/Factorio/bin/x64/factorio`
        : `${process.env.HOME}/Library/Application Support/Steam/steamapps/common/Factorio/factorio.app/Contents/MacOS/factorio`)

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = join(HERE, 'fixtures', 'code-store-import.json')
const WRITE_FIXTURE = process.argv.includes('--write-fixture')
const flag = name => {
    const i = process.argv.indexOf(name)
    return i === -1 ? undefined : process.argv[i + 1]
}
const BOOK_FILE = flag('--book')
const CHUNK_LIMIT = 400
const HEADER = /^\/\/#probe (\d+)\/(\d+)\n/

if (BOOK_FILE === undefined) {
    console.error(
        'Usage: node tools/oracle/probe-code-store-import.mjs --book <file> [--write-fixture]'
    )
    process.exit(1)
}

/* A running game would share the GUI session; refuse rather than race it. */
const running = spawnSync('pgrep', ['-x', 'factorio'], { encoding: 'utf8' })
if (running.status === 0) {
    console.error(`Refusing to run: a Factorio process is open (PIDs ${running.stdout.trim()}).`)
    process.exit(1)
}

const bookText = readFileSync(resolve(BOOK_FILE), 'utf8').trim()

const versionOut = spawnSync(BIN, ['--version'], { encoding: 'utf8' }).stdout ?? ''
const binaryLine = versionOut.split('\n')[0].trim()
const binaryVersion = (binaryLine.match(/(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1)
if (binaryVersion.length !== 3) {
    console.error(`Could not read a version out of ${BIN}: ${JSON.stringify(binaryLine)}`)
    process.exit(1)
}
const MOD_FACTORIO_VERSION = `${binaryVersion[0]}.${binaryVersion[1]}`

const DATA_DIR = [join(dirname(BIN), '..', 'data'), join(dirname(BIN), '..', '..', 'data')]
    .map(p => resolve(p))
    .find(p => existsSync(join(p, 'core')))
if (!DATA_DIR) {
    console.error(`No data/core next to ${BIN}`)
    process.exit(1)
}

/* ------------------------------------------------------------ helpers */

const sha256 = text => createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex')
const byteLength = text => Buffer.byteLength(text, 'utf8')

/** The decoded JSON of a blueprint or book string: a leading version byte, then base64 of zlib. */
const decodeString = s =>
    JSON.parse(inflateSync(Buffer.from(s.slice(1), 'base64')).toString('utf8'))

/** The #code book inside a decoded book, found by label at the top level. */
function findCodeBook(bookJson) {
    const top = bookJson.blueprint_book.blueprints ?? []
    const entry = top.find(e => e.blueprint_book?.label === '#code')
    return entry?.blueprint_book
}

/** The first blueprint of the #code book, with its entity list. */
function programOf(codeBook) {
    const first = (codeBook?.blueprints ?? []).find(e => e.blueprint !== undefined)
    return first?.blueprint
}

/** Constant combinators sorted by entity_number, so the order is the file's, not the game's. */
const combinatorsOf = bp =>
    (bp?.entities ?? [])
        .filter(e => e.name === 'constant-combinator')
        .sort((a, b) => a.entity_number - b.entity_number)

/* ------------------------------------------------------- read the file */

const fileJson = decodeString(bookText)
const fileCode = findCodeBook(fileJson)
const fileProgram = programOf(fileCode)
if (fileProgram === undefined) {
    console.error('The input has no #code book with a blueprint in it.')
    process.exit(1)
}
const fileCombinators = combinatorsOf(fileProgram)
const fileChunks = fileCombinators.map(e => e.player_description ?? '')
const fileTags = fileCombinators[0]?.tags
const fileBackupCode = fileTags?.code ?? ''
const fileBackupSha = fileTags?.sha256 ?? ''

/* ------------------------------------------------------------ mod */

const MOD = 'bp_code_store_import'
const DUMP = 'code-store-import-dump.json'
const EXPORT = 'code-store-export.txt'

const work = mkdtempSync(join(tmpdir(), 'fbe-oracle-'))
const writeData = join(work, 'write-data')
const modPath = join(work, 'mods', `${MOD}_0.0.1`)
mkdirSync(writeData, { recursive: true })
mkdirSync(modPath, { recursive: true })

writeFileSync(
    join(modPath, 'info.json'),
    JSON.stringify({
        name: MOD,
        version: '0.0.1',
        title: 'Code store import probe',
        author: 'oracle',
        factorio_version: MOD_FACTORIO_VERSION,
        dependencies: ['base'],
    })
)
writeFileSync(
    join(modPath, 'control.lua'),
    `script.on_init(function()
  local inv = game.create_inventory(1)
  inv[1].set_stack{name = "blueprint-book"}
  local rc = inv[1].import_stack([==[${bookText}]==])
  local book = inv[1].is_blueprint_book
  helpers.write_file(${JSON.stringify(EXPORT)}, inv[1].export_stack())
  helpers.write_file(${JSON.stringify(DUMP)}, helpers.table_to_json({
    import_result = rc,
    is_blueprint_book = book,
    valid = inv[1].valid,
  }))
  error("DUMPED-OK")
end)
`
)
writeFileSync(
    join(work, 'config.ini'),
    `[path]\nread-data=${DATA_DIR}\nwrite-data=${writeData}\n[general]\n[other]\n`
)

const res = spawnSync(
    BIN,
    [
        '--create',
        join(work, 'p.zip'),
        '--mod-directory',
        join(work, 'mods'),
        '--config',
        join(work, 'config.ini'),
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
)
const dumpPath = join(writeData, 'script-output', DUMP)
const exportPath = join(writeData, 'script-output', EXPORT)
if (!existsSync(dumpPath) || !existsSync(exportPath)) {
    console.error('No dump. tail:\n' + ((res.stdout ?? '') + (res.stderr ?? '')).slice(-2500))
    process.exit(1)
}
const dump = JSON.parse(readFileSync(dumpPath, 'utf8'))
const exportString = readFileSync(exportPath, 'utf8').trim()

/* --------------------------------------------------------- decode export */

const exportJson = decodeString(exportString)
const exportCode = findCodeBook(exportJson)
const exportProgram = programOf(exportCode)
const exportCombinators = combinatorsOf(exportProgram)
const exportChunks = exportCombinators.map(e => e.player_description ?? '')

/* ------------------------------------------------------------- checks */

const headerIndex = text => {
    const m = HEADER.exec(text)
    return m === null ? undefined : { index: Number(m[1]), count: Number(m[2]) }
}
const headers = exportChunks.map(headerIndex)
const indices = headers.map(h => h?.index)
const count = headers[0]?.count
const reassembled = exportChunks
    .map(text => ({ text, index: headerIndex(text)?.index ?? 0 }))
    .sort((a, b) => a.index - b.index)
    .map(({ text }) => text.replace(HEADER, ''))
    .join('')

const exportTags = exportCombinators[0]?.tags
const checks = {
    importAccepted: dump.import_result === 0,
    isBlueprintBook: dump.is_blueprint_book === true,
    codeBookLabelKept: exportCode?.label === '#code',
    programLabelKept: exportProgram?.label === fileProgram.label,
    entityCountKept: (exportProgram?.entities ?? []).length === (fileProgram.entities ?? []).length,
    combinatorCountKept: exportCombinators.length === fileCombinators.length,
    chunksByteIdentical:
        exportChunks.length === fileChunks.length &&
        exportChunks.every(
            (text, i) => Buffer.compare(Buffer.from(text), Buffer.from(fileChunks[i])) === 0
        ),
    firstTagsPreserved: isDeepStrictEqual(exportTags, fileTags),
    everyChunkHeaded:
        headers.every(h => h !== undefined) &&
        headers.every(h => h.count === count) &&
        [...indices].sort((a, b) => a - b).every((v, i) => v === i + 1),
    chunksWithinLimit: exportChunks.every(text => byteLength(text) <= CHUNK_LIMIT),
    reassembledEqualsBackup: reassembled === fileBackupCode,
    reassembledSha256MatchesTags: sha256(reassembled) === fileBackupSha,
}
const verdict = Object.values(checks).every(Boolean) ? 'unchanged' : 'changed (see checks)'

const reassembledSha = sha256(reassembled)
const summary = {
    verdict,
    checks,
    chunks: { count: exportChunks.length, headerCount: count, bytes: exportChunks.map(byteLength) },
    programBytes: byteLength(reassembled),
    programSha256: reassembledSha,
}

/* ------------------------------------------------------------ output */

console.log(`=== binary: ${binaryLine}`)
console.log(`input: ${resolve(BOOK_FILE)} (${byteLength(bookText)} bytes)`)
for (const [k, v] of Object.entries(checks)) console.log(`${v ? 'ok  ' : 'FAIL'} ${k}`)
console.log(`verdict: ${verdict}`)
console.log(`program: ${summary.programBytes} bytes, sha256 ${reassembledSha}`)

if (WRITE_FIXTURE) {
    const fixture = {
        question:
            'After writeProgram stores a realistic #code program in a book, does the game hand it back unchanged on import and export?',
        probe: 'tools/oracle/probe-code-store-import.mjs',
        test: 'tests/headless/code-store-game-import.test.ts',
        factorioVersion: binaryVersion.join('.'),
        binary: binaryLine,
        date: new Date().toISOString().slice(0, 10),
        input: {
            source: 'tests/headless/code-store-book.test.ts (CODE_STORE_BOOK_OUT) with tests/helpers/code-store-sample.ts',
            bookBytes: byteLength(bookText),
            bookSha256: sha256(bookText),
            programBytes: byteLength(fileBackupCode),
            programSha256: fileBackupSha,
            combinators: fileCombinators.length,
        },
        verdict,
        checks,
        chunks: summary.chunks,
        program: { bytes: summary.programBytes, sha256: reassembledSha },
        caveats: [
            'The check compares the game export with the file, decoded in Node with zlib. The game JSON reader is not used.',
            'The first combinator tags round-trip as a whole object. The game keeps tags as given, and the sha256 backup is part of them.',
            'The reassembly is reproduced in JS here. decodeProgram is checked in the vitest test against this fixture.',
        ],
    }
    writeFileSync(FIXTURE, JSON.stringify(fixture, null, 4) + '\n')
    console.log(`fixture: ${FIXTURE}`)
}
