import { GUI } from 'dat.gui'
import EDITOR, { Blueprint, Book, GridPattern, Editor, FD, localisedName } from '@probe/editor'
import { storedJson } from './storage'
import { blueprintLabels } from './bookLabels'

GUI.TEXT_CLOSED = 'Close Settings'
GUI.TEXT_OPEN = 'Open Settings'

const COLOR_DARK = 0x303030
const COLOR_LIGHT = 0xc9c9c9
const isDarkColor = (color: number): boolean => color === COLOR_DARK

export function initSettingsPane(
    editor: Editor,
    changeBookIndex: (index: number) => void | Promise<void>
): {
    changeBook: (bpOrBook: Book | Blueprint) => void
} {
    const gui = new GUI({
        autoPlace: false,
        hideable: false,
        closeOnTop: true,
        closed: localStorage.getItem('dat.gui.closed') === 'true',
        width: 320,
    })

    gui.domElement.style.overflowX = 'hidden'
    gui.domElement.style.overflowY = 'auto'
    gui.domElement.style.maxHeight = `${window.innerHeight}px`
    window.addEventListener('resize', () => {
        gui.domElement.style.maxHeight = `${window.innerHeight}px`
    })

    window.addEventListener('visibilitychange', () =>
        localStorage.setItem('dat.gui.closed', String(gui.closed))
    )

    document.body.appendChild(gui.domElement)

    /*
        The blueprints of the loaded book, one label each (PLAN.md 4.8). It replaces the
        BP Book Index slider. Clicking a label goes through changeBookIndex, the same
        path the slider took. The folder is the first control, as the slider was.
    */
    const bookFolder = gui.addFolder('Blueprints in book')
    bookFolder.open()
    const bookFolderList = bookFolder.domElement.querySelector('ul')
    if (bookFolderList === null) throw new Error('dat.gui folder has no list element')
    const labelsItem = document.createElement('li')
    labelsItem.className = 'blueprint-labels'
    bookFolderList.appendChild(labelsItem)
    // dat.gui places each folder inside a row element; hiding the row hides the folder.
    const bookFolderRow = bookFolder.domElement.parentElement ?? bookFolder.domElement

    const renderBlueprintLabels = (book: Book | undefined): void => {
        labelsItem.replaceChildren()
        if (book === undefined) {
            bookFolderRow.style.display = 'none'
            return
        }
        bookFolderRow.style.display = ''
        const labels = blueprintLabels(book.entries(), book.activeIndex)
        if (labels.length === 0) {
            const empty = document.createElement('p')
            empty.className = 'blueprint-labels-empty'
            empty.textContent = 'This book has no blueprints.'
            labelsItem.append(empty)
            return
        }
        for (const item of labels) {
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'blueprint-label'
            button.style.paddingLeft = `${6 + item.depth * 12}px`
            button.textContent = item.label === '' ? `(blueprint ${item.index + 1})` : item.label
            if (item.active) {
                button.classList.add('active')
                button.setAttribute('aria-current', 'true')
            }
            button.addEventListener('click', () => {
                void changeBookIndex(item.index)
            })
            labelsItem.append(button)
        }
    }

    const changeBook = (bpOrBook: Book | Blueprint): void => {
        renderBlueprintLabels(bpOrBook instanceof Book ? bpOrBook : undefined)
    }

    if (localStorage.getItem('moveSpeed')) {
        const moveSpeed = Number(localStorage.getItem('moveSpeed'))
        editor.moveSpeed = moveSpeed
    }
    gui.add({ moveSpeed: editor.moveSpeed }, 'moveSpeed', 5, 20)
        .name('Move Speed')
        .onChange((moveSpeed: number) => {
            localStorage.setItem('moveSpeed', moveSpeed.toString())
            editor.moveSpeed = moveSpeed
        })

    if (localStorage.getItem('pattern')) {
        const pattern = localStorage.getItem('pattern') as GridPattern
        editor.gridPattern = pattern
    }
    gui.add({ pattern: editor.gridPattern }, 'pattern', ['checker', 'grid'])
        .name('Grid Pattern')
        .onChange((pattern: GridPattern) => {
            localStorage.setItem('pattern', pattern)
            editor.gridPattern = pattern
        })

    if (localStorage.getItem('darkTheme')) {
        const darkTheme = localStorage.getItem('darkTheme') === 'true'
        editor.gridColor = darkTheme ? COLOR_DARK : COLOR_LIGHT
    }
    gui.add({ darkTheme: isDarkColor(editor.gridColor) }, 'darkTheme')
        .name('Dark Mode')
        .onChange((darkTheme: boolean) => {
            localStorage.setItem('darkTheme', darkTheme.toString())
            editor.gridColor = darkTheme ? COLOR_DARK : COLOR_LIGHT
        })

    if (localStorage.getItem('debug')) {
        const debug = Boolean(localStorage.getItem('debug'))
        editor.debug = debug
    }
    gui.add({ debug: editor.debug }, 'debug')
        .name('Debug')
        .onChange((debug: boolean) => {
            if (debug) {
                localStorage.setItem('debug', 'true')
            } else {
                localStorage.removeItem('debug')
            }
            editor.debug = debug
        })

    if (localStorage.getItem('limitWireReach')) {
        const limitWireReach = localStorage.getItem('limitWireReach') === 'true'
        editor.limitWireReach = limitWireReach
    }
    gui.add({ limitWireReach: editor.limitWireReach }, 'limitWireReach')
        .name('Limit Wires Length')
        .onChange((limitWireReach: boolean) => {
            localStorage.setItem('limitWireReach', limitWireReach.toString())
            editor.limitWireReach = limitWireReach
        })

    const oilOutpostStored = storedJson<typeof editor.oilOutpostSettings>('oilOutpostSettings')
    if (oilOutpostStored) {
        editor.oilOutpostSettings = oilOutpostStored
    }
    window.addEventListener('visibilitychange', () =>
        localStorage.setItem('oilOutpostSettings', JSON.stringify(editor.oilOutpostSettings))
    )

    const oilOutpostSettings = new Proxy(editor.oilOutpostSettings, {
        set: (settings, key, value) => {
            settings[key as string] = value
            editor.oilOutpostSettings = settings
            return true
        },
    })

    function getModulesObjFor(entityName: string): Record<string, string> {
        return (
            FD.getModulesFor(entityName)
                // `order` is optional on ItemPrototype and 7 of the 340 items in
                // data.json omit it - no module does today, but a comparator that
                // can throw would take the whole settings pane with it, and there
                // is nothing catching above this. Unordered sorts first.
                .sort((a, b) => (a.order ?? '').localeCompare(b.order ?? ''))
                .reduce<Record<string, string>>(
                    (obj, item) => {
                        obj[localisedName(item)] = item.name
                        return obj
                    },
                    { None: 'none' }
                )
        )
    }

    const oilOutpostFolder = gui.addFolder('Oil Outpost Generator Settings')
    oilOutpostFolder.add(oilOutpostSettings, 'DEBUG').name('Debug')
    oilOutpostFolder
        .add(oilOutpostSettings, 'PUMPJACK_MODULE', getModulesObjFor('pumpjack'))
        .name('Pumpjack Modules')
    oilOutpostFolder
        .add(oilOutpostSettings, 'MIN_GAP_BETWEEN_UNDERGROUNDS', 1, 9, 1)
        .name('Min Gap > < UPipes')
    oilOutpostFolder.add(oilOutpostSettings, 'BEACONS').name('Beacons')
    oilOutpostFolder
        .add(oilOutpostSettings, 'MIN_AFFECTED_ENTITIES', 1, 12, 1)
        .name('Min Affect. Pumpjacks')
    oilOutpostFolder
        .add(oilOutpostSettings, 'BEACON_MODULE', getModulesObjFor('beacon'))
        .name('Beacon Modules')

    // Keybinds folder
    const keybindsFolder = gui.addFolder('Keybinds')

    EDITOR.forEachAction(action => {
        const name = action.prettyName
        if (name.includes('Quickbar')) return
        keybindsFolder.add(action, 'keyCombo').name(name).listen()
    })

    const quickbarFolder = keybindsFolder.addFolder('Quickbar')

    EDITOR.forEachAction(action => {
        const name = action.prettyName
        if (!name.includes('Quickbar')) return
        quickbarFolder.add(action, 'keyCombo').name(name).listen()
    })

    keybindsFolder
        .add({ resetDefaults: () => EDITOR.resetKeybinds() }, 'resetDefaults')
        .name('Reset Defaults')

    return { changeBook }
}
