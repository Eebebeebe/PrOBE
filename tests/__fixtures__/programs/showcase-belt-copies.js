// Asks for a belt tier and a recipe, then pastes as many copies of basic_block
// as one yellow-belt-fed assembler row can take, and says how many in the log.
function gui() {
    return {
        belt_type: { type: 'belt_type' },
        recipe: { type: 'assembly_machine_recipe' },
    }
}

function instance(args) {
    const block = factorio.get_blueprint('basic_block')
    block.filter_entity('assembly_machine').set_recipe(args.recipe)
    block.filter_entity('belt').upgrade_all(args.belt_type)

    const copies = factorio.machines_for_belt(args.belt_type, args.recipe, 'assembling-machine-2')
    console.log(`pasting ${copies} copies, ${block.width} tiles apart`)

    const out = new Blueprint()
    for (let i = 0; i < copies; i++) out.paste(block, i * block.width, 0)
    return out
}
