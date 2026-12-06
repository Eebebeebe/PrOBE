/*
    The three 3c.0 cases that probe-text-limits.mjs did not run (PLAN.md 3c.0 acceptance):

      1. An entity-free blueprint: a description and label on a blueprint with
         no entities must survive import_stack -> export_stack like one with
         entities.
      2. A 10-character control: the ten bytes "0123456789" in a blueprint
         description, to rule out a bug that only shows up with long text.
      3. The literal "]==]" (the Lua long-bracket closer) in a blueprint
         description and in a constant combinator's player_description. A
         generated Lua string that held it would break, so the game's answer
         is the one that counts.

    Each case is a pure round trip, the same method as probe-text-limits.mjs:
    the blueprint string is built here in Node, handed to the game as hex (no
    escaping in Lua), imported with LuaItemStack.import_stack, exported with
    export_stack, and the export is decoded here in Node and compared with what
    went in.

    Usage:
        node tools/oracle/probe-text-limits-gaps.mjs                  # print summary
        node tools/oracle/probe-text-limits-gaps.mjs --write-fixture  # recapture

    Refuses to run while a Factorio GUI process is open (never race the user's
    game). FACTORIO_BIN defaults to the Linux Steam-via-Flatpak path, as in the
    other probes.
*/
import { inflateSync, deflateSync } from 'node:zlib'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const BIN =
    process.env.FACTORIO_BIN ??
    (process.platform === 'linux'
        ? `${process.env.HOME}/.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common/Factorio/bin/x64_/factorio`
        : `${process.env.HOME}/Library/Application Support/Steam/steamapps/common/Factorio/factorio.app/Contents/MacOS/factorio`)

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = join(HERE, 'fixtures', 'text-limits-gaps.json')
const WRITE_FIXTURE = process.argv.includes('--write-fixture')

const running = spawnSync('pgrep', ['-x', 'factorio'], { encoding: 'utf8' })
if (running.status === 0) {
    console.error('A Factorio process is running. Close the game first.')
    process.exit(1)
}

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

/* --------------------------------------------------------------- cases */

const VERSION = 562954250027018 // 2.1.25 blueprint version stamp, as the editor writes it

/** A blueprint string as Factorio writes it: "0" + base64(zlib(JSON)). */
const encodeBlueprint = json =>
    `0${deflateSync(Buffer.from(JSON.stringify(json), 'utf8')).toString('base64')}`
const decodeBlueprint = s =>
    JSON.parse(inflateSync(Buffer.from(s.slice(1), 'base64')).toString('utf8'))

const icons = [{ signal: { name: 'iron-plate' }, index: 1 }]
const cases = [
    {
        name: 'entity-free-blueprint',
        question: 'A blueprint with no entities keeps its description and label.',
        blueprint: {
            item: 'blueprint',
            label: 'entity-free label',
            description: 'entity-free description with 0123456789',
            icons,
            entities: [],
            version: VERSION,
        },
        check: exported => ({
            description: exported.description,
            label: exported.label,
            entityCount: (exported.entities ?? []).length,
        }),
        expect: {
            description: 'entity-free description with 0123456789',
            label: 'entity-free label',
            entityCount: 0,
        },
    },
    {
        name: 'control-10-chars',
        question: 'Ten bytes of text in a blueprint description come back exactly.',
        blueprint: {
            item: 'blueprint',
            label: 'control',
            description: '0123456789',
            icons,
            entities: [{ entity_number: 1, name: 'iron-chest', position: { x: 0.5, y: 0.5 } }],
            version: VERSION,
        },
        check: exported => ({ description: exported.description }),
        expect: { description: '0123456789' },
    },
    {
        name: 'long-bracket-closer-description',
        question: 'The literal ]==] in a blueprint description comes back exactly.',
        blueprint: {
            item: 'blueprint',
            label: 'closer',
            description: 'before ]==] after',
            icons,
            entities: [{ entity_number: 1, name: 'iron-chest', position: { x: 0.5, y: 0.5 } }],
            version: VERSION,
        },
        check: exported => ({ description: exported.description }),
        expect: { description: 'before ]==] after' },
    },
    {
        name: 'long-bracket-closer-player-description',
        question:
            'The literal ]==] in a constant combinator player_description comes back exactly.',
        blueprint: {
            item: 'blueprint',
            label: 'closer-cc',
            description: 'x',
            icons,
            entities: [
                {
                    entity_number: 1,
                    name: 'constant-combinator',
                    position: { x: 0.5, y: 0.5 },
                    player_description: 'code ]==] more',
                },
            ],
            version: VERSION,
        },
        check: exported => ({ playerDescription: exported.entities?.[0]?.player_description }),
        expect: { playerDescription: 'code ]==] more' },
    },
]

// The check functions run on the decoded export; the blueprint itself is the input.
for (const c of cases) {
    c.string = encodeBlueprint({ blueprint: c.blueprint })
    // Sanity: the input decodes to what we built, so a bad encoder cannot pass for the game.
    if (JSON.stringify(decodeBlueprint(c.string).blueprint) !== JSON.stringify(c.blueprint)) {
        throw new Error(`encoder round trip failed for ${c.name}`)
    }
}

/* ------------------------------------------------------------------ mod */

const MOD = 'bp_text_limits_gaps'
const DUMP = 'text-limits-gaps-probe.json'

const work = mkdtempSync(join(tmpdir(), 'fbe-oracle-'))
const writeData = join(work, 'write-data')
const modDir = join(work, 'mods')
const modPath = join(modDir, `${MOD}_0.0.1`)
mkdirSync(writeData, { recursive: true })
mkdirSync(modPath, { recursive: true })

writeFileSync(
    join(modPath, 'info.json'),
    JSON.stringify({
        name: MOD,
        version: '0.0.1',
        title: 'Text limit gaps for PrOBE code storage',
        author: 'oracle',
        factorio_version: MOD_FACTORIO_VERSION,
        dependencies: ['base'],
    })
)

// Each string travels as hex, so no Lua escaping is needed.
const hex = s => Buffer.from(s, 'utf8').toString('hex')
const luaCases = cases.map(
    c => `{name = ${JSON.stringify(c.name)}, hex = ${JSON.stringify(hex(c.string))}}`
)

writeFileSync(
    join(modPath, 'control.lua'),
    `
local CASES = {${luaCases.join(',\n')}}
local out = {errors = {}, cases = {}}

local function decode(h)
  return (h:gsub('%x%x', function(p) return string.char(tonumber(p, 16)) end))
end

script.on_init(function()
  for _, c in ipairs(CASES) do
    local ok, err = pcall(function()
      local inv = game.create_inventory(1)
      local code = inv[1].import_stack(decode(c.hex))
      out.cases[c.name] = {importCode = code, export = inv[1].export_stack()}
    end)
    if not ok then out.errors[c.name] = tostring(err) end
  end
  helpers.write_file("${DUMP}", helpers.table_to_json(out))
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
        modDir,
        '--config',
        join(work, 'config.ini'),
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
)

const dumpPath = join(writeData, 'script-output', DUMP)
if (!existsSync(dumpPath)) {
    console.error(
        `No dump. Mod declared factorio_version ${MOD_FACTORIO_VERSION} against ${binaryLine}.\n` +
            'Factorio tail:\n' +
            ((res.stdout ?? '') + (res.stderr ?? '')).slice(-4000)
    )
    process.exit(1)
}

const d = JSON.parse(readFileSync(dumpPath, 'utf8'))
const errors = Object.values(d.errors ?? {})
if (errors.length > 0) {
    for (const e of errors) console.error(`! ${e}`)
    process.exit(1)
}

/* -------------------------------------------------------------- results */

const results = cases.map(c => {
    const got = d.cases[c.name]
    const exported = decodeBlueprint(got.export).blueprint
    const observed = c.check(exported)
    const exact = JSON.stringify(observed) === JSON.stringify(c.expect)
    return {
        name: c.name,
        question: c.question,
        importCode: got.importCode,
        observed,
        expected: c.expect,
        verdict: exact ? 'exact' : 'differs',
    }
})

console.log(`=== binary: ${binaryLine}`)
for (const r of results)
    console.log(
        `${r.name}: ${r.verdict} (import code ${r.importCode})${r.verdict === 'exact' ? '' : ' observed ' + JSON.stringify(r.observed)}`
    )

if (WRITE_FIXTURE) {
    const fixture = {
        question:
            'Do the 3c.0 gap cases (entity-free blueprint, 10-character control, literal ]==] in a description and in a combinator comment) survive import_stack -> export_stack exactly?',
        probe: 'tools/oracle/probe-text-limits-gaps.mjs',
        factorioVersion: binaryVersion.join('.'),
        binary: binaryLine,
        capturedOn: new Date().toISOString().slice(0, 10),
        results,
    }
    writeFileSync(FIXTURE, JSON.stringify(fixture, null, 4) + '\n')
    console.log(`\nwrote ${FIXTURE}`)
    console.log('now run: npx vp check --fix')
}
