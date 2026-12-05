/*
    The headless editor core: the blueprint model and the string codec, with no
    PixiJS, DOM or editor UI. Imported as `@probe/editor/core` by code that must
    run in Node, a Web Worker or Docker - the scripting engine and its tests.

    Three guards keep it that way:
      - tests/headless/core-imports.test.ts: no core file imports pixi.js, the
        globals, containers/ or UI/;
      - packages/editor/tsconfig.core.json: core type-checks without the DOM
        library (run by tests/headless/core-typecheck.test.ts);
      - tests/headless/no-pixi.test.ts: this entry point loads while pixi.js
        cannot be imported at all.
*/
export { Blueprint, oilOutpostSettings, getFactorioVersion, railGridStep } from './Blueprint'
export type { BlueprintBounds, BlueprintEvents, IOilOutpostSettings } from './Blueprint'
export { Book } from './Book'
export { pasteInto } from './paste'
export { planEntityPlacement } from './placement'
export type { EntityPlacement } from './placement'
export { flipBlueprint, rotateBlueprint } from './transform'
export {
    beltItemsPerSecond,
    craftingSpeed,
    craftsPerSecond,
    itemsPerSecond,
    machinesForBelt,
    qualifiedCraftingSpeed,
} from './rates'
export type { ModuleEffects, QualifiedSpeedInputs } from './rates'
export type { OnConflict, PasteOptions, PasteResult } from './paste'
export type { PasteConflict } from './errors'
export type { AddOptions, BookEntryInfo, BookEntryKind, FindOptions } from './Book'
export { Entity } from './Entity'
export { Tile } from './Tile'
export {
    decode,
    encode,
    getAndClearLoadWarnings,
    ModdedBlueprintError,
    TrainBlueprintError,
    CorruptedBlueprintStringError,
    BookWithNoBlueprintsError,
} from './bpString'
export { default as FD, isModule, loadData, qualityLevel, recipeCategories } from './factorioData'
export { coreSettings, CoreSettings } from './config'
export {
    AmbiguousLabelError,
    BookPathError,
    CollisionError,
    IllegalFlipError,
    IncompatibleUpgradeError,
    InvalidQualityError,
    InvalidRecipeError,
    ParityError,
    TextTooLongError,
} from './errors'
export { TEXT_LIMITS, utf8Length } from './textLimits'
