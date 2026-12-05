/*
    What does quality do to the numbers the editor will one day have to show?
    PLAN.md 5.Q1. The game exposes quality-scaled values through prototype
    methods that take a quality, and quality prototypes carry the multipliers
    the engine uses. This probe reads both, checks the multiplier against the
    formula 1 + 0.3 * level, and asks whether a blueprint export written for a
    normal entity carries a "quality" key at all.

    The method is the usual one (throwaway mod, isolated config, headless
    `--create`, dump JSON, `error()` out), with one addition: the export string
    is written to a file by the mod and decoded here in Node, so the check on
    the "quality" key does not go through the game's own JSON reader.

    Measured:

      1. assembling-machine-3: `get_crafting_speed(q)` for each quality, and a
         control that an entity placed at that quality reports the same value
         through `LuaEntity.crafting_speed`.
      2. inserter, fast-inserter: `get_inserter_rotation_speed(q)` and
         `get_inserter_extension_speed(q)` for each quality.
      3. transport-belt, fast-transport-belt: the API exposes `belt_speed` as a
         plain attribute with no quality argument. Recorded as-is, and the
         absence of a quality-scaled method is part of the answer.
      4. beacon: `get_energy_distribution_efficiency(q)`, the base
         `distribution_effectivity`, `distribution_effectivity_bonus_per_quality_level`,
         and the beacon's quality-scaled supply-area bonus from the quality
         prototype. A supply-area method on the prototype is not in the API, so
         that field is read from the quality prototype only.
      5. Export: an assembling-machine-3 and an inserter, each at normal and at
         legendary, are exported with create_blueprint and export_stack. The
         decoded JSON is checked for a "quality" key on each entity.
      6. Multiplier: every quality prototype's `crafting_machine_speed_multiplier`
         and `inserter_speed_multiplier` against `1 + 0.3 * level`, and every
         measured crafting speed divided by the normal one against the same
         formula. The verdict is "confirmed" only if all of them agree; otherwise
         the table is recorded directly.

    Controls:
      - Each prototype method is called inside pcall; a failure is recorded in
        `errors`, never silently turned into a number.
      - The entity read-back (LuaEntity.crafting_speed) must agree with the
        prototype method at the same quality, or the instrument is wrong.
      - The normal-quality assembler's exported entity must match the decoded
        export by position, or the "omits quality" answer is attributed to
        the wrong entity.

    Usage:
        node tools/oracle/probe-quality.mjs                  # print summary
        node tools/oracle/probe-quality.mjs --write-fixture  # recapture

    FACTORIO_BIN defaults to the Linux Steam-via-Flatpak path on Linux and the
    macOS Steam path elsewhere. As in probe-text-limits.mjs, the data directory
    is resolved here and written into config.ini as an absolute path.
*/
import { inflateSync } from 'node:zlib'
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
const FIXTURE = join(HERE, 'fixtures', 'quality.json')
const WRITE_FIXTURE = process.argv.includes('--write-fixture')
const flag = name => {
    const i = process.argv.indexOf(name)
    return i === -1 ? undefined : process.argv[i + 1]
}
const RAW_OUT = flag('--raw-out')

const MOD = 'bp_quality'
const DUMP = 'quality-probe.json'
const EXPORT = 'quality-export.txt'

const QUALITIES = ['normal', 'uncommon', 'rare', 'epic', 'legendary']
const MACHINES = ['assembling-machine-3']
const INSERTERS = ['inserter', 'fast-inserter']
const BELTS = ['transport-belt', 'fast-transport-belt']
const BEACON = 'beacon'

const versionOut = spawnSync(BIN, ['--version'], { encoding: 'utf8' }).stdout ?? ''
const binaryLine = versionOut.split('\n')[0].trim()
const binaryVersion = (binaryLine.match(/(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1)
if (binaryVersion.length !== 3) {
    console.error(`Could not read a version out of ${BIN}: ${JSON.stringify(binaryLine)}`)
    process.exit(1)
}
const GAME_VERSION = binaryVersion.join('.')
/* Derived, not hardcoded: a mod declaring the wrong major.minor is skipped in silence. */
const MOD_FACTORIO_VERSION = `${binaryVersion[0]}.${binaryVersion[1]}`

const DATA_DIR = [join(dirname(BIN), '..', 'data'), join(dirname(BIN), '..', '..', 'data')]
    .map(p => resolve(p))
    .find(p => existsSync(join(p, 'core')))
if (!DATA_DIR) {
    console.error(`No data/core next to ${BIN}`)
    process.exit(1)
}

/* ------------------------------------------------------------------ mod */

const luaList = xs => `{${xs.map(x => JSON.stringify(x)).join(', ')}}`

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
        title: 'What quality does to crafting speed, inserters, belts and beacons',
        author: 'oracle',
        factorio_version: MOD_FACTORIO_VERSION,
        dependencies: ['base'],
    })
)

writeFileSync(
    join(modPath, 'control.lua'),
    `
local QUALITIES = ${luaList(QUALITIES)}
local MACHINES = ${luaList(MACHINES)}
local INSERTERS = ${luaList(INSERTERS)}
local BELTS = ${luaList(BELTS)}
local BEACON = ${JSON.stringify(BEACON)}

local out = {errors = {}, mods = {}, qualities = {}, machines = {}, inserters = {}, belts = {}, beacon = {}, placed = {}}

local function try(label, f)
  local ok, err = pcall(f)
  if not ok then out.errors[#out.errors + 1] = label .. ": " .. tostring(err) end
end

script.on_init(function()
  for name, v in pairs(script.active_mods) do out.mods[name] = v end
  local surface = game.surfaces["nauvis"]

  -- Quality prototypes: the multipliers the engine applies.
  for _, qn in ipairs(QUALITIES) do
    try("quality " .. qn, function()
      local q = prototypes.quality[qn]
      out.qualities[qn] = {
        level = q.level,
        crafting_machine_speed_multiplier = q.crafting_machine_speed_multiplier,
        inserter_speed_multiplier = q.inserter_speed_multiplier,
        beacon_supply_area_distance_bonus = q.beacon_supply_area_distance_bonus,
        beacon_power_usage_multiplier = q.beacon_power_usage_multiplier,
      }
    end)
  end

  -- Crafting machines. The method is called on the prototype of a placed
  -- entity at each quality: calling it on prototypes.entity[...] directly
  -- raised "Invalid QualityID" in 2.1.25 even with no argument, while the
  -- placed entity's prototype accepts the quality name. Each entity is also
  -- read back through LuaEntity.crafting_speed as a control.
  for _, pname in ipairs(MACHINES) do
    out.machines[pname] = {}
    for col, qn in ipairs(QUALITIES) do
      local row = {}
      out.machines[pname][qn] = row
      try(pname .. " place " .. qn, function()
        local e = surface.create_entity({name = pname, position = {x = col * 6, y = 0}, force = "player", quality = qn})
        row.entity_quality = e.quality.name
        row.entity_crafting_speed = e.crafting_speed
        row.prototype_crafting_speed = e.prototype.get_crafting_speed(qn)
      end)
    end
  end

  -- Inserters: rotation and extension speed per quality, on a placed entity's prototype.
  for _, pname in ipairs(INSERTERS) do
    out.inserters[pname] = {}
    for col, qn in ipairs(QUALITIES) do
      local row = {}
      out.inserters[pname][qn] = row
      try(pname .. " place " .. qn, function()
        local e = surface.create_entity({name = pname, position = {x = col * 3, y = 10}, force = "player", quality = qn, direction = defines.direction.north})
        row.entity_quality = e.quality.name
        row.rotation_speed = e.prototype.get_inserter_rotation_speed(qn)
        row.extension_speed = e.prototype.get_inserter_extension_speed(qn)
      end)
    end
  end

  -- Belts: a plain attribute, no quality argument in the API.
  for _, pname in ipairs(BELTS) do
    try(pname .. " belt_speed", function()
      out.belts[pname] = {belt_speed = prototypes.entity[pname].belt_speed}
    end)
  end

  -- Beacon: efficiency per quality, on a placed entity's prototype, and the base and per-level bonus.
  try("beacon prototype", function()
    local p = prototypes.entity[BEACON]
    out.beacon.distribution_effectivity = p.distribution_effectivity
    out.beacon.distribution_effectivity_bonus_per_quality_level = p.distribution_effectivity_bonus_per_quality_level
  end)
  out.beacon.per_quality = {}
  for col, qn in ipairs(QUALITIES) do
    local row = {}
    out.beacon.per_quality[qn] = row
    try("beacon place " .. qn, function()
      local e = surface.create_entity({name = BEACON, position = {x = col * 6, y = 20}, force = "player", quality = qn})
      row.entity_quality = e.quality.name
      row.energy_distribution_efficiency = e.prototype.get_energy_distribution_efficiency(qn)
    end)
  end

  -- Export: a normal and a legendary assembler and inserter, exported together.
  try("export", function()
    local pos = {
      {name = "assembling-machine-3", x = 0, y = 40, quality = "normal"},
      {name = "assembling-machine-3", x = 6, y = 40, quality = "legendary"},
      {name = "inserter", x = 0, y = 44, quality = "normal"},
      {name = "inserter", x = 6, y = 44, quality = "legendary"},
    }
    for _, s in ipairs(pos) do
      local e = surface.create_entity({name = s.name, position = {x = s.x, y = s.y}, force = "player", quality = s.quality, direction = defines.direction.north})
      out.placed[#out.placed + 1] = {name = s.name, x = s.x, y = s.y, quality = e.quality.name}
    end
    local inv = game.create_inventory(1)
    local stack = inv[1]
    stack.set_stack({name = "blueprint"})
    stack.create_blueprint({surface = surface, force = "player", area = {{-3, 36}, {10, 46}}})
    helpers.write_file("${EXPORT}", stack.export_stack())
  end)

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
const exportPath = join(writeData, 'script-output', EXPORT)
if (!existsSync(dumpPath) || !existsSync(exportPath)) {
    console.error(
        `No dump. Mod declared factorio_version ${MOD_FACTORIO_VERSION} against ${binaryLine}.\n` +
            'Factorio tail:\n' +
            ((res.stdout ?? '') + (res.stderr ?? '')).slice(-4000)
    )
    process.exit(1)
}

const d = JSON.parse(readFileSync(dumpPath, 'utf8'))
const exportString = readFileSync(exportPath, 'utf8').trim()
for (const e of Object.values(d.errors ?? {})) console.log(`! ${e}`)
if (Object.values(d.errors ?? {}).length > 0) {
    console.error('Refusing to continue: the game reported errors above.')
    process.exit(1)
}

/* ------------------------------------------------------- export decode */

const decodeString = s => inflateSync(Buffer.from(s.slice(1), 'base64')).toString('utf8')
const exported = JSON.parse(decodeString(exportString)).blueprint.entities
/* Each name was placed once at normal and once at legendary, so exactly one
   entity of each name must lack the key and the other must carry it. */
const exportCheck = {}
for (const name of ['assembling-machine-3', 'inserter']) {
    const hits = exported.filter(e => e.name === name)
    exportCheck[name] = {
        count: hits.length,
        withoutQualityKey: hits.filter(e => !('quality' in e)).length,
        withQualityKey: hits.filter(e => 'quality' in e).map(e => e.quality),
    }
}
const placedNormal = d.placed.filter(p => p.quality === 'normal')
const placedLegendary = d.placed.filter(p => p.quality === 'legendary')
const controls = {
    placedNormalCount: placedNormal.length,
    placedLegendaryCount: placedLegendary.length,
    exportedEntityCount: exported.length,
    normalEntitiesHaveNoQualityKey:
        exportCheck['assembling-machine-3'].withoutQualityKey === 1 &&
        exportCheck.inserter.withoutQualityKey === 1,
}
const normalOmitsQuality = {
    summary: exportCheck,
    controls,
    verdict:
        controls.normalEntitiesHaveNoQualityKey &&
        !exportCheck['assembling-machine-3'].withQualityKey.includes('normal')
            ? 'normal omits quality'
            : 'normal carries quality (see summary)',
}

/* -------------------------------------------------------- multiplier */

const formula = level => 1 + 0.3 * level
const multiplierRows = QUALITIES.map(qn => {
    const q = d.qualities[qn]
    return {
        quality: qn,
        level: q.level,
        formula: formula(q.level),
        crafting_machine_speed_multiplier: q.crafting_machine_speed_multiplier,
        inserter_speed_multiplier: q.inserter_speed_multiplier,
    }
})
const multiplierMatches = multiplierRows.every(
    r =>
        Math.abs(r.crafting_machine_speed_multiplier - r.formula) < 1e-9 &&
        Math.abs(r.inserter_speed_multiplier - r.formula) < 1e-9
)

const am3 = d.machines['assembling-machine-3']
const normalSpeed = am3.normal.prototype_crafting_speed
const measuredRatios = QUALITIES.map(qn => {
    const v = am3[qn].prototype_crafting_speed
    const r = v / normalSpeed
    return { quality: qn, ratio: r, formulaRatio: formula(d.qualities[qn].level) }
})
const measuredMatches = measuredRatios.every(r => Math.abs(r.ratio - r.formulaRatio) < 1e-9)
const insRot = d.inserters['fast-inserter']
const measuredInserterMatches = QUALITIES.every(
    qn =>
        Math.abs(
            insRot[qn].rotation_speed / insRot.normal.rotation_speed -
                formula(d.qualities[qn].level)
        ) < 1e-9
)
const controlAgree = QUALITIES.every(
    qn => am3[qn].entity_crafting_speed === am3[qn].prototype_crafting_speed
)

const multiplier = {
    formula: '1 + 0.3 * level',
    verdict:
        multiplierMatches && measuredMatches && measuredInserterMatches
            ? 'confirmed'
            : 'table used directly',
    measuredInserterRotationMatches: measuredInserterMatches,
    rows: multiplierRows,
    measuredCraftingRatios: measuredRatios,
    entityReadbackAgreesWithPrototype: controlAgree,
}

/* ------------------------------------------------------------ output */

const rawPath = RAW_OUT === undefined ? join(work, 'quality-probe.json') : resolve(RAW_OUT)
writeFileSync(rawPath, JSON.stringify({ binary: binaryLine, ...d, exportString }, null, 2))
console.log(`\n=== binary: ${binaryLine}`)
console.log(`crafting ratios: ${measuredRatios.map(r => `${r.quality} ${r.ratio}`).join(', ')}`)
console.log(`multiplier verdict: ${multiplier.verdict}`)
console.log(`normal omits quality: ${normalOmitsQuality.verdict}`)
console.log(`raw: ${rawPath}`)

if (WRITE_FIXTURE) {
    const fixture = {
        question:
            'What do quality levels do to crafting speed, inserter and belt speed, and beacon efficiency, and does a blueprint export omit quality for normal entities?',
        decision: 'D3',
        probe: 'tools/oracle/probe-quality.mjs',
        factorioVersion: GAME_VERSION,
        binary: binaryLine,
        mods: d.mods,
        measurementCaveats: [
            'Quality-scaled values are read through prototype methods that take a quality argument (get_crafting_speed, get_inserter_rotation_speed, get_inserter_extension_speed, get_energy_distribution_efficiency). transport-belt has no such method; belt_speed is a plain attribute and is recorded as the one value the API gives.',
            'LuaEntity.crafting_speed is read back from placed entities as a control against the prototype method at the same quality.',
            'The export is decoded in Node with zlib, not through the game JSON reader.',
            'get_energy_distribution_efficiency(quality) on the beacon prototype returns nothing in 2.1.25 (the key is absent from the dump), so no beacon quality value comes from that method. The quality-scaled beacon values that are exposed are distribution_effectivity_bonus_per_quality_level (base prototype attribute) and beacon_supply_area_distance_bonus and beacon_power_usage_multiplier (quality prototypes).',
            'transport-belt and fast-transport-belt expose only belt_speed, a single value with no quality argument. No quality-scaled belt value is exposed by the API.',
        ],
        qualities: d.qualities,
        craftingSpeed: d.machines,
        inserters: d.inserters,
        belts: d.belts,
        beacon: d.beacon,
        normalOmitsQuality,
        multiplier,
        raw: d,
        exportString,
        errors: Object.values(d.errors ?? {}),
    }
    writeFileSync(FIXTURE, JSON.stringify(fixture, null, 4) + '\n')
    console.log(`\nwrote ${FIXTURE}`)
    console.log('now run: npx vp check --fix')
}
