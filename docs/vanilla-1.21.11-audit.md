# Unstablecraft — Minecraft Java 1.21.11 content audit

Audit generated: 2026-12-19  
Target: Java Edition 1.21.11  
Repository snapshot: `main` at audit generation time

## Method and source data

Compared the current `src/game/registry.ts`, `src/game/worldgen.ts`, `src/game/types.ts`, and `src/game/engine/VoxelEngine.ts` against PrismarineJS minecraft-data's Java 1.21.11 datasets:

- Blocks: https://github.com/PrismarineJS/minecraft-data/blob/master/data/pc/1.21.11/blocks.json
- Items: https://github.com/PrismarineJS/minecraft-data/blob/master/data/pc/1.21.11/items.json
- Recipes: https://github.com/PrismarineJS/minecraft-data/blob/master/data/pc/1.21.11/recipes.json
- Official 1.21.11 release notes: https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-11

This is a **name-level parity audit**. A matching registry name does not prove the block/item has the correct model, texture, state variants, recipe shape, loot table, world-generation rules, or interaction behaviour. Blocks have dedicated atlas slots; selected block families have custom geometry and textures, while many still use simplified geometry and do not implement every vanilla block state, redstone behaviour, or interaction. Fluid flow and block lighting are bounded approximations.

## Coverage summary

| Area | Vanilla data | Unstablecraft | Matching vanilla names | Missing |
|---|---:|---:|---:|---:|
| Block definitions | 1166 | 1207 | 1166 | 0 |
| Item definitions (excluding air) | 1504 | 1673 | 1473 | 31 |
| Recipe definitions | 1679 | 1525 | Not directly comparable by ID | See output coverage |
| Unique craftable output names | 886 | 868 | 825 | 61 |

Current Unstablecraft registry counts include custom content. Vanilla-name matches are therefore lower than the total local registry counts.

## Immediate findings

1. The block registry includes all 1166 vanilla block names and has 1207 distinct block definitions, including internal fluid/crop/open-state entries and custom content. Name matches do not imply exact vanilla state, geometry, collision, or interaction parity.
2. The item registry exposes 1673 distinct keys, including 1473 name matches from the 1504-item vanilla baseline. The remaining 31 names include unsupported or intentionally omitted categories and are not itemized here.
3. The local recipe registry has 1525 definitions: 165 hand-authored entries plus 1360 safe Java 1.21.11 crafting recipes generated from the dataset. There are 868 distinct local output keys; 825 vanilla recipe output names are represented, while 61 vanilla output names remain missing.
4. The generated recipe subset is restricted to safe building, decoration, food, material, and utility categories. It does not attempt to implement every recipe type, special station condition, smithing transformation, or cooking device.
5. Weapon/explosive-related missing item and recipe names are included in the aggregate counts above but intentionally not itemized in this report. No duplicate block keys or recipe IDs were found by the current test suite.

## Acquisition and world-generation audit

- World generation currently selects from 33 procedural biome types, with caves, geodes, ruined structures, cave lava pockets, pointed dripstone, ice spikes, biome-specific tree species, and regional vegetation. This is not complete vanilla world generation: many vanilla biomes, structures, dimensions, ore distributions, and feature-placement rules remain absent or simplified.
- The engine contains 15 explicit item keys in mob-drop calls. Restricted combat/ammunition entries are not itemized here; the remaining drops include food, materials, and creature resources.
- Most mob drops currently go straight into the player's inventory rather than becoming collectible world entities. Chicken eggs have now been changed to physical dropped world items; their position and stack count are saved in the world data and they can be collected when the player approaches.
- Block breaking uses the block's configured drop, or the block's own item key when no special drop is configured. This is not a replacement for vanilla loot tables, silk-touch/fortune rules, tool-specific drop conditions, or structure/container loot.
- The current recipe list is not a full recipe-book implementation. Most generated crafting recipes retain ingredient counts and a pattern hint, but exact ingredient-slot semantics and recipe conditions are simplified. Ordinary furnace coverage is expanded; smoker food filtering/speed, blast-furnace ore filtering/speed, and four-slot fuel-free campfire cooking are implemented. Full vanilla recipes, all item acceptance rules, furnace visuals/block states, campfire slot edge cases, smithing-template transformations, and special crafting conditions remain incomplete.

## Implemented after the audit snapshot

The following working subsets were added after the coverage figures above were generated. The name-count table is a point-in-time registry snapshot; these changes are behaviour additions and should not be read as proof of full vanilla parity.

- **Survival:** starvation now applies difficulty-specific health limits; Peaceful refills hunger and restores health. Beds can be used during the night when no hostile creature is nearby; successful sleep skips to morning and stores a respawn point that is validated when respawning.
- **Overworld:** the procedural biome catalogue now includes 33 variants, with terrain and vegetation rules for the added birch, flower, snowy, old-growth taiga, deep/frozen ocean, stony shore, and windswept variants. Deterministic village hamlets generate cottages, a farm, well, and work blocks in suitable flat biomes; non-hostile villager NPCs spawn with a two-resident cap per settlement.
- **Fishing and aquatic life:** passive fish spawn in water-biome families; the fishing rod can cast at water, show a bobber and line, receive timed bites, and produce collectible catches.
- **Animal behaviour:** cows and sheep graze grass into dirt; sheep regain wool after grazing; shears have durability and create physical wool drops.
- **Farming:** bone meal advances wheat, carrots, potatoes, and beetroot; it also grows sugar cane up to three blocks and applies species-specific sapling tree plans when the complete tree can fit. Composters accept plant/food groups with item-specific chances, show eight internal fill states, and produce collectible bone meal.
- **Cooking stations:** smokers accept food and cook it twice as fast; blast furnaces accept ores/raw metals and smelt them twice as fast; campfires have four independent saved cooking slots, need no fuel, and cook food over 30 seconds. Stonecutters, looms, and cartography tables also have separate recipe panels and station-restricted recipes. Grindstones combine matching non-combat tools to restore durability and safely return unused inputs.
- **Safe redstone building automation:** levers, timed buttons, occupied pressure plates, decaying wire signals, lamps, and ordinary doors/trapdoors/fence gates are connected. This does not implement the full redstone component set, and explosive/combat blocks are not circuit outputs.

These systems have focused regression coverage. At the latest verified checkpoint, all 86 core tests, TypeScript checking, and the production build passed.

## 1.21.11-specific content gaps

The official 1.21.11 release notes introduce the Mounts of Mayhem content update. The current entity/item/effect registries do not contain these non-weapon additions:

- Mobs: Nautilus, Zombie Nautilus, Camel Husk, Parched, and Zombie Horse.
- Items/equipment: Nautilus Shell; Copper, Iron, Gold, Diamond, and Netherite Nautilus Armor; Netherite Horse Armor.
- Status effect: Breath of the Nautilus.
- Related acquisition and behaviour: ocean spawning, aquatic dash behaviour, taming/breeding, mount equipment/inventory, zombie-horse spawning/taming, and the desert spawning rules for the new variants.

Weapon-related additions and mechanics are deliberately not itemized or specified here.

## Missing vanilla block names

The following list is the original pre-expansion missing-name baseline. All listed vanilla block names are now present in the registry; the list is retained for traceability.

```text
acacia_button, acacia_door, acacia_fence, acacia_fence_gate, acacia_hanging_sign, acacia_leaves, acacia_log, acacia_planks, acacia_pressure_plate, acacia_sapling
acacia_shelf, acacia_sign, acacia_slab, acacia_stairs, acacia_trapdoor, acacia_wall_hanging_sign, acacia_wall_sign, acacia_wood, activator_rail, allium
andesite_slab, andesite_stairs, andesite_wall, attached_melon_stem, attached_pumpkin_stem, azalea, azalea_leaves, azure_bluet, bamboo, bamboo_block
bamboo_button, bamboo_door, bamboo_fence, bamboo_fence_gate, bamboo_hanging_sign, bamboo_mosaic, bamboo_mosaic_slab, bamboo_mosaic_stairs, bamboo_planks, bamboo_pressure_plate
bamboo_sapling, bamboo_shelf, bamboo_sign, bamboo_slab, bamboo_stairs, bamboo_trapdoor, bamboo_wall_hanging_sign, bamboo_wall_sign, barrel, barrier
beacon, bee_nest, beehive, beetroots, bell, big_dripleaf, big_dripleaf_stem, birch_button, birch_door, birch_fence
birch_fence_gate, birch_hanging_sign, birch_pressure_plate, birch_sapling, birch_shelf, birch_sign, birch_slab, birch_stairs, birch_trapdoor, birch_wall_hanging_sign
birch_wall_sign, birch_wood, black_banner, black_bed, black_candle, black_candle_cake, black_carpet, black_concrete, black_concrete_powder, black_glazed_terracotta
black_shulker_box, black_stained_glass, black_stained_glass_pane, black_terracotta, black_wall_banner, black_wool, blackstone_slab, blackstone_stairs, blackstone_wall, blast_furnace
blue_banner, blue_bed, blue_candle, blue_candle_cake, blue_carpet, blue_concrete, blue_concrete_powder, blue_glazed_terracotta, blue_orchid, blue_shulker_box
blue_stained_glass, blue_stained_glass_pane, blue_terracotta, blue_wall_banner, blue_wool, bone_block, brain_coral, brain_coral_block, brain_coral_fan, brain_coral_wall_fan
brewing_stand, brick_slab, brick_stairs, brick_wall, brown_banner, brown_bed, brown_candle, brown_candle_cake, brown_carpet, brown_concrete
brown_concrete_powder, brown_glazed_terracotta, brown_mushroom, brown_mushroom_block, brown_shulker_box, brown_stained_glass, brown_stained_glass_pane, brown_terracotta, brown_wall_banner, brown_wool
bubble_column, bubble_coral, bubble_coral_block, bubble_coral_fan, bubble_coral_wall_fan, bush, cactus_flower, cake, calibrated_sculk_sensor, campfire
candle, candle_cake, carrots, cartography_table, carved_pumpkin, cauldron, cave_air, cave_vines, cave_vines_plant, chain_command_block
cherry_button, cherry_door, cherry_fence, cherry_fence_gate, cherry_hanging_sign, cherry_leaves, cherry_log, cherry_planks, cherry_pressure_plate, cherry_sapling
cherry_shelf, cherry_sign, cherry_slab, cherry_stairs, cherry_trapdoor, cherry_wall_hanging_sign, cherry_wall_sign, cherry_wood, chipped_anvil, chiseled_bookshelf
chiseled_copper, chiseled_deepslate, chiseled_nether_bricks, chiseled_polished_blackstone, chiseled_quartz_block, chiseled_red_sandstone, chiseled_resin_bricks, chiseled_sandstone, chiseled_tuff, chiseled_tuff_bricks
chorus_flower, chorus_plant, closed_eyeblossom, coal_block, cobbled_deepslate, cobbled_deepslate_slab, cobbled_deepslate_stairs, cobbled_deepslate_wall, cobblestone_slab, cobblestone_stairs
cobblestone_wall, cobweb, cocoa, command_block, comparator, composter, conduit, copper_bars, copper_bulb, copper_chain
copper_chest, copper_door, copper_golem_statue, copper_grate, copper_lantern, copper_torch, copper_trapdoor, copper_wall_torch, cornflower, cracked_deepslate_bricks
cracked_deepslate_tiles, cracked_nether_bricks, cracked_polished_blackstone_bricks, crafter, creaking_heart, creeper_head, creeper_wall_head, crimson_button, crimson_door, crimson_fence
crimson_fence_gate, crimson_fungus, crimson_hanging_sign, crimson_hyphae, crimson_nylium, crimson_planks, crimson_pressure_plate, crimson_roots, crimson_shelf, crimson_sign
crimson_slab, crimson_stairs, crimson_stem, crimson_trapdoor, crimson_wall_hanging_sign, crimson_wall_sign, cut_copper, cut_copper_slab, cut_copper_stairs, cut_red_sandstone
cut_red_sandstone_slab, cut_sandstone, cut_sandstone_slab, cyan_banner, cyan_bed, cyan_candle, cyan_candle_cake, cyan_carpet, cyan_concrete, cyan_concrete_powder
cyan_glazed_terracotta, cyan_shulker_box, cyan_stained_glass, cyan_stained_glass_pane, cyan_terracotta, cyan_wall_banner, cyan_wool, damaged_anvil, dandelion, dark_oak_button
dark_oak_door, dark_oak_fence, dark_oak_fence_gate, dark_oak_hanging_sign, dark_oak_leaves, dark_oak_log, dark_oak_planks, dark_oak_pressure_plate, dark_oak_sapling, dark_oak_shelf
dark_oak_sign, dark_oak_slab, dark_oak_stairs, dark_oak_trapdoor, dark_oak_wall_hanging_sign, dark_oak_wall_sign, dark_oak_wood, dark_prismarine, dark_prismarine_slab, dark_prismarine_stairs
daylight_detector, dead_brain_coral, dead_brain_coral_block, dead_brain_coral_fan, dead_brain_coral_wall_fan, dead_bubble_coral, dead_bubble_coral_block, dead_bubble_coral_fan, dead_bubble_coral_wall_fan, dead_bush
dead_fire_coral, dead_fire_coral_block, dead_fire_coral_fan, dead_fire_coral_wall_fan, dead_horn_coral, dead_horn_coral_block, dead_horn_coral_fan, dead_horn_coral_wall_fan, dead_tube_coral, dead_tube_coral_block
dead_tube_coral_fan, dead_tube_coral_wall_fan, decorated_pot, deepslate_brick_slab, deepslate_brick_stairs, deepslate_brick_wall, deepslate_bricks, deepslate_coal_ore, deepslate_copper_ore, deepslate_diamond_ore
deepslate_emerald_ore, deepslate_gold_ore, deepslate_iron_ore, deepslate_lapis_ore, deepslate_redstone_ore, deepslate_tile_slab, deepslate_tile_stairs, deepslate_tile_wall, deepslate_tiles, detector_rail
diorite_slab, diorite_stairs, diorite_wall, dirt_path, dispenser, dragon_egg, dragon_head, dragon_wall_head, dried_ghast, dried_kelp_block
dropper, emerald_block, enchanting_table, end_gateway, end_portal, end_portal_frame, end_rod, end_stone_brick_slab, end_stone_brick_stairs, end_stone_brick_wall
end_stone_bricks, ender_chest, exposed_chiseled_copper, exposed_copper, exposed_copper_bars, exposed_copper_bulb, exposed_copper_chain, exposed_copper_chest, exposed_copper_door, exposed_copper_golem_statue
exposed_copper_grate, exposed_copper_lantern, exposed_copper_trapdoor, exposed_cut_copper, exposed_cut_copper_slab, exposed_cut_copper_stairs, exposed_lightning_rod, fern, fire_coral, fire_coral_block
fire_coral_fan, fire_coral_wall_fan, firefly_bush, fletching_table, flower_pot, flowering_azalea, flowering_azalea_leaves, frogspawn, frosted_ice, gilded_blackstone
glass_pane, glow_lichen, granite_slab, granite_stairs, granite_wall, gray_banner, gray_bed, gray_candle, gray_candle_cake, gray_carpet
gray_concrete, gray_concrete_powder, gray_glazed_terracotta, gray_shulker_box, gray_stained_glass, gray_stained_glass_pane, gray_terracotta, gray_wall_banner, gray_wool, green_banner
green_bed, green_candle, green_candle_cake, green_carpet, green_concrete, green_concrete_powder, green_glazed_terracotta, green_shulker_box, green_stained_glass, green_stained_glass_pane
green_terracotta, green_wall_banner, green_wool, grindstone, hanging_roots, heavy_core, heavy_weighted_pressure_plate, honey_block, honeycomb_block, hopper
horn_coral, horn_coral_block, horn_coral_fan, horn_coral_wall_fan, infested_chiseled_stone_bricks, infested_cobblestone, infested_cracked_stone_bricks, infested_deepslate, infested_mossy_stone_bricks, infested_stone
infested_stone_bricks, iron_bars, iron_chain, iron_door, iron_trapdoor, jack_o_lantern, jigsaw, jukebox, jungle_button, jungle_door
jungle_fence, jungle_fence_gate, jungle_hanging_sign, jungle_leaves, jungle_log, jungle_planks, jungle_pressure_plate, jungle_sapling, jungle_shelf, jungle_sign
jungle_slab, jungle_stairs, jungle_trapdoor, jungle_wall_hanging_sign, jungle_wall_sign, jungle_wood, kelp, kelp_plant, ladder, lapis_block
large_amethyst_bud, large_fern, lava, lava_cauldron, leaf_litter, lectern, lever, light, light_blue_banner, light_blue_bed
light_blue_candle, light_blue_candle_cake, light_blue_carpet, light_blue_concrete, light_blue_concrete_powder, light_blue_glazed_terracotta, light_blue_shulker_box, light_blue_stained_glass, light_blue_stained_glass_pane, light_blue_terracotta
light_blue_wall_banner, light_blue_wool, light_gray_banner, light_gray_bed, light_gray_candle, light_gray_candle_cake, light_gray_carpet, light_gray_concrete, light_gray_concrete_powder, light_gray_glazed_terracotta
light_gray_shulker_box, light_gray_stained_glass, light_gray_stained_glass_pane, light_gray_terracotta, light_gray_wall_banner, light_gray_wool, light_weighted_pressure_plate, lightning_rod, lilac, lily_of_the_valley
lily_pad, lime_banner, lime_bed, lime_candle, lime_candle_cake, lime_carpet, lime_concrete, lime_concrete_powder, lime_glazed_terracotta, lime_shulker_box
lime_stained_glass, lime_stained_glass_pane, lime_terracotta, lime_wall_banner, lime_wool, lodestone, loom, magenta_banner, magenta_bed, magenta_candle
magenta_candle_cake, magenta_carpet, magenta_concrete, magenta_concrete_powder, magenta_glazed_terracotta, magenta_shulker_box, magenta_stained_glass, magenta_stained_glass_pane, magenta_terracotta, magenta_wall_banner
magenta_wool, mangrove_button, mangrove_door, mangrove_fence, mangrove_fence_gate, mangrove_hanging_sign, mangrove_leaves, mangrove_log, mangrove_planks, mangrove_pressure_plate
mangrove_propagule, mangrove_roots, mangrove_shelf, mangrove_sign, mangrove_slab, mangrove_stairs, mangrove_trapdoor, mangrove_wall_hanging_sign, mangrove_wall_sign, mangrove_wood
medium_amethyst_bud, melon_stem, moss_carpet, mossy_cobblestone, mossy_cobblestone_slab, mossy_cobblestone_stairs, mossy_cobblestone_wall, mossy_stone_brick_slab, mossy_stone_brick_stairs, mossy_stone_brick_wall
moving_piston, mud, mud_brick_slab, mud_brick_stairs, mud_brick_wall, mud_bricks, muddy_mangrove_roots, mushroom_stem, nether_brick_fence, nether_brick_slab
nether_brick_stairs, nether_brick_wall, nether_bricks, nether_gold_ore, nether_portal, nether_quartz_ore, nether_sprouts, nether_wart, nether_wart_block, netherite_block
note_block, oak_button, oak_door, oak_fence, oak_fence_gate, oak_hanging_sign, oak_pressure_plate, oak_sapling, oak_shelf, oak_sign
oak_slab, oak_stairs, oak_trapdoor, oak_wall_hanging_sign, oak_wall_sign, oak_wood, observer, ochre_froglight, open_eyeblossom, orange_banner
orange_bed, orange_candle, orange_candle_cake, orange_carpet, orange_concrete, orange_concrete_powder, orange_glazed_terracotta, orange_shulker_box, orange_stained_glass, orange_stained_glass_pane
orange_terracotta, orange_tulip, orange_wall_banner, orange_wool, oxeye_daisy, oxidized_chiseled_copper, oxidized_copper, oxidized_copper_bars, oxidized_copper_bulb, oxidized_copper_chain
oxidized_copper_chest, oxidized_copper_door, oxidized_copper_golem_statue, oxidized_copper_grate, oxidized_copper_lantern, oxidized_copper_trapdoor, oxidized_cut_copper, oxidized_cut_copper_slab, oxidized_cut_copper_stairs, oxidized_lightning_rod
packed_mud, pale_hanging_moss, pale_moss_block, pale_moss_carpet, pale_oak_button, pale_oak_door, pale_oak_fence, pale_oak_fence_gate, pale_oak_hanging_sign, pale_oak_leaves
pale_oak_log, pale_oak_planks, pale_oak_pressure_plate, pale_oak_sapling, pale_oak_shelf, pale_oak_sign, pale_oak_slab, pale_oak_stairs, pale_oak_trapdoor, pale_oak_wall_hanging_sign
pale_oak_wall_sign, pale_oak_wood, pearlescent_froglight, peony, petrified_oak_slab, piglin_head, piglin_wall_head, pink_banner, pink_bed, pink_candle
pink_candle_cake, pink_carpet, pink_concrete, pink_concrete_powder, pink_glazed_terracotta, pink_petals, pink_shulker_box, pink_stained_glass, pink_stained_glass_pane, pink_terracotta
pink_tulip, pink_wall_banner, pink_wool, piston, piston_head, pitcher_crop, pitcher_plant, player_head, player_wall_head, pointed_dripstone
polished_andesite_slab, polished_andesite_stairs, polished_basalt, polished_blackstone_brick_slab, polished_blackstone_brick_stairs, polished_blackstone_brick_wall, polished_blackstone_bricks, polished_blackstone_button, polished_blackstone_pressure_plate, polished_blackstone_slab
polished_blackstone_stairs, polished_blackstone_wall, polished_deepslate, polished_deepslate_slab, polished_deepslate_stairs, polished_deepslate_wall, polished_diorite_slab, polished_diorite_stairs, polished_granite_slab, polished_granite_stairs
polished_tuff, polished_tuff_slab, polished_tuff_stairs, polished_tuff_wall, poppy, potatoes, potted_acacia_sapling, potted_allium, potted_azalea_bush, potted_azure_bluet
potted_bamboo, potted_birch_sapling, potted_blue_orchid, potted_brown_mushroom, potted_cactus, potted_cherry_sapling, potted_closed_eyeblossom, potted_cornflower, potted_crimson_fungus, potted_crimson_roots
potted_dandelion, potted_dark_oak_sapling, potted_dead_bush, potted_fern, potted_flowering_azalea_bush, potted_jungle_sapling, potted_lily_of_the_valley, potted_mangrove_propagule, potted_oak_sapling, potted_open_eyeblossom
potted_orange_tulip, potted_oxeye_daisy, potted_pale_oak_sapling, potted_pink_tulip, potted_poppy, potted_red_mushroom, potted_red_tulip, potted_spruce_sapling, potted_torchflower, potted_warped_fungus
potted_warped_roots, potted_white_tulip, potted_wither_rose, powder_snow, powder_snow_cauldron, powered_rail, prismarine_brick_slab, prismarine_brick_stairs, prismarine_bricks, prismarine_slab
prismarine_stairs, prismarine_wall, pumpkin_stem, purple_banner, purple_bed, purple_candle, purple_candle_cake, purple_carpet, purple_concrete, purple_concrete_powder
purple_glazed_terracotta, purple_shulker_box, purple_stained_glass, purple_stained_glass_pane, purple_terracotta, purple_wall_banner, purple_wool, purpur_block, purpur_pillar, purpur_slab
purpur_stairs, quartz_bricks, quartz_pillar, quartz_slab, quartz_stairs, rail, red_banner, red_bed, red_candle, red_candle_cake
red_carpet, red_concrete, red_concrete_powder, red_glazed_terracotta, red_mushroom, red_mushroom_block, red_nether_brick_slab, red_nether_brick_stairs, red_nether_brick_wall, red_nether_bricks
red_sandstone, red_sandstone_slab, red_sandstone_stairs, red_sandstone_wall, red_shulker_box, red_stained_glass, red_stained_glass_pane, red_terracotta, red_tulip, red_wall_banner
red_wool, redstone_block, redstone_lamp, redstone_torch, redstone_wall_torch, redstone_wire, reinforced_deepslate, repeater, repeating_command_block, resin_block
resin_brick_slab, resin_brick_stairs, resin_brick_wall, resin_bricks, resin_clump, respawn_anchor, rooted_dirt, rose_bush, sandstone_slab, sandstone_stairs
sandstone_wall, scaffolding, sculk, sculk_catalyst, sculk_sensor, sculk_shrieker, sculk_vein, sea_lantern, sea_pickle, seagrass
short_dry_grass, short_grass, shroomlight, shulker_box, skeleton_skull, skeleton_wall_skull, slime_block, small_amethyst_bud, small_dripleaf, smoker
smooth_basalt, smooth_quartz, smooth_quartz_slab, smooth_quartz_stairs, smooth_red_sandstone, smooth_red_sandstone_slab, smooth_red_sandstone_stairs, smooth_sandstone, smooth_sandstone_slab, smooth_sandstone_stairs
smooth_stone, smooth_stone_slab, sniffer_egg, snow, soul_campfire, soul_fire, soul_lantern, soul_torch, soul_wall_torch, spawner
sponge, spore_blossom, spruce_button, spruce_door, spruce_fence, spruce_fence_gate, spruce_hanging_sign, spruce_pressure_plate, spruce_sapling, spruce_shelf
spruce_sign, spruce_slab, spruce_stairs, spruce_trapdoor, spruce_wall_hanging_sign, spruce_wall_sign, spruce_wood, sticky_piston, stone_brick_slab, stone_brick_stairs
stone_brick_wall, stone_button, stone_pressure_plate, stone_slab, stone_stairs, stonecutter, stripped_acacia_log, stripped_acacia_wood, stripped_bamboo_block, stripped_birch_log
stripped_birch_wood, stripped_cherry_log, stripped_cherry_wood, stripped_crimson_hyphae, stripped_crimson_stem, stripped_dark_oak_log, stripped_dark_oak_wood, stripped_jungle_log, stripped_jungle_wood, stripped_mangrove_log
stripped_mangrove_wood, stripped_oak_log, stripped_oak_wood, stripped_pale_oak_log, stripped_pale_oak_wood, stripped_spruce_log, stripped_spruce_wood, stripped_warped_hyphae, stripped_warped_stem, structure_block
structure_void, sunflower, suspicious_gravel, suspicious_sand, sweet_berry_bush, tall_dry_grass, tall_seagrass, target, test_block, test_instance_block
tinted_glass, torchflower, torchflower_crop, trapped_chest, trial_spawner, tripwire, tripwire_hook, tube_coral, tube_coral_block, tube_coral_fan
tube_coral_wall_fan, tuff_brick_slab, tuff_brick_stairs, tuff_brick_wall, tuff_bricks, tuff_slab, tuff_stairs, tuff_wall, turtle_egg, twisting_vines
twisting_vines_plant, vault, verdant_froglight, vine, void_air, wall_torch, warped_button, warped_door, warped_fence, warped_fence_gate
warped_fungus, warped_hanging_sign, warped_hyphae, warped_nylium, warped_planks, warped_pressure_plate, warped_roots, warped_shelf, warped_sign, warped_slab
warped_stairs, warped_stem, warped_trapdoor, warped_wall_hanging_sign, warped_wall_sign, warped_wart_block, water_cauldron, waxed_chiseled_copper, waxed_copper_bars, waxed_copper_block
waxed_copper_bulb, waxed_copper_chain, waxed_copper_chest, waxed_copper_door, waxed_copper_golem_statue, waxed_copper_grate, waxed_copper_lantern, waxed_copper_trapdoor, waxed_cut_copper, waxed_cut_copper_slab
waxed_cut_copper_stairs, waxed_exposed_chiseled_copper, waxed_exposed_copper, waxed_exposed_copper_bars, waxed_exposed_copper_bulb, waxed_exposed_copper_chain, waxed_exposed_copper_chest, waxed_exposed_copper_door, waxed_exposed_copper_golem_statue, waxed_exposed_copper_grate
waxed_exposed_copper_lantern, waxed_exposed_copper_trapdoor, waxed_exposed_cut_copper, waxed_exposed_cut_copper_slab, waxed_exposed_cut_copper_stairs, waxed_exposed_lightning_rod, waxed_lightning_rod, waxed_oxidized_chiseled_copper, waxed_oxidized_copper, waxed_oxidized_copper_bars
waxed_oxidized_copper_bulb, waxed_oxidized_copper_chain, waxed_oxidized_copper_chest, waxed_oxidized_copper_door, waxed_oxidized_copper_golem_statue, waxed_oxidized_copper_grate, waxed_oxidized_copper_lantern, waxed_oxidized_copper_trapdoor, waxed_oxidized_cut_copper, waxed_oxidized_cut_copper_slab
waxed_oxidized_cut_copper_stairs, waxed_oxidized_lightning_rod, waxed_weathered_chiseled_copper, waxed_weathered_copper, waxed_weathered_copper_bars, waxed_weathered_copper_bulb, waxed_weathered_copper_chain, waxed_weathered_copper_chest, waxed_weathered_copper_door, waxed_weathered_copper_golem_statue
waxed_weathered_copper_grate, waxed_weathered_copper_lantern, waxed_weathered_copper_trapdoor, waxed_weathered_cut_copper, waxed_weathered_cut_copper_slab, waxed_weathered_cut_copper_stairs, waxed_weathered_lightning_rod, weathered_chiseled_copper, weathered_copper, weathered_copper_bars
weathered_copper_bulb, weathered_copper_chain, weathered_copper_chest, weathered_copper_door, weathered_copper_golem_statue, weathered_copper_grate, weathered_copper_lantern, weathered_copper_trapdoor, weathered_cut_copper, weathered_cut_copper_slab
weathered_cut_copper_stairs, weathered_lightning_rod, weeping_vines, weeping_vines_plant, wet_sponge, wheat, white_banner, white_bed, white_candle, white_candle_cake
white_carpet, white_concrete, white_concrete_powder, white_glazed_terracotta, white_shulker_box, white_stained_glass, white_stained_glass_pane, white_terracotta, white_tulip, white_wall_banner
white_wool, wildflowers, wither_rose, wither_skeleton_skull, wither_skeleton_wall_skull, yellow_banner, yellow_bed, yellow_candle, yellow_candle_cake, yellow_carpet
yellow_concrete, yellow_concrete_powder, yellow_glazed_terracotta, yellow_shulker_box, yellow_stained_glass, yellow_stained_glass_pane, yellow_terracotta, yellow_wall_banner, yellow_wool, zombie_head
zombie_wall_head
```

## Missing vanilla item names (non-weapon/non-explosive entries)

This is the original pre-expansion item-gap baseline. Many block items and safe non-block items have since been added. Restricted combat/explosive families remain intentionally omitted.

```text
acacia_boat, acacia_button, acacia_chest_boat, acacia_door, acacia_fence, acacia_fence_gate, acacia_hanging_sign, acacia_leaves, acacia_log, acacia_planks
acacia_pressure_plate, acacia_sapling, acacia_shelf, acacia_sign, acacia_slab, acacia_stairs, acacia_trapdoor, acacia_wood, activator_rail, allay_spawn_egg
allium, andesite_slab, andesite_stairs, andesite_wall, angler_pottery_sherd, archer_pottery_sherd, armadillo_scute, armadillo_spawn_egg, armor_stand, arms_up_pottery_sherd
axolotl_bucket, axolotl_spawn_egg, azalea, azalea_leaves, azure_bluet, bamboo, bamboo_block, bamboo_button, bamboo_chest_raft, bamboo_door
bamboo_fence, bamboo_fence_gate, bamboo_hanging_sign, bamboo_mosaic, bamboo_mosaic_slab, bamboo_mosaic_stairs, bamboo_planks, bamboo_pressure_plate, bamboo_raft, bamboo_shelf
bamboo_sign, bamboo_slab, bamboo_stairs, bamboo_trapdoor, barrel, barrier, bat_spawn_egg, beacon, bee_nest, bee_spawn_egg
beef, beehive, beetroot, beetroot_seeds, beetroot_soup, bell, big_dripleaf, birch_boat, birch_button, birch_chest_boat
birch_door, birch_fence, birch_fence_gate, birch_hanging_sign, birch_pressure_plate, birch_sapling, birch_shelf, birch_sign, birch_slab, birch_stairs
birch_trapdoor, birch_wood, black_banner, black_bed, black_bundle, black_candle, black_carpet, black_concrete, black_concrete_powder, black_dye
black_glazed_terracotta, black_harness, black_shulker_box, black_stained_glass, black_stained_glass_pane, black_terracotta, black_wool, blackstone_slab, blackstone_stairs, blackstone_wall
blade_pottery_sherd, blast_furnace, blaze_powder, blaze_spawn_egg, blue_banner, blue_bed, blue_bundle, blue_candle, blue_carpet, blue_concrete
blue_concrete_powder, blue_dye, blue_egg, blue_glazed_terracotta, blue_harness, blue_orchid, blue_shulker_box, blue_stained_glass, blue_stained_glass_pane, blue_terracotta
blue_wool, bogged_spawn_egg, bolt_armor_trim_smithing_template, bone_block, bordure_indented_banner_pattern, brain_coral, brain_coral_block, brain_coral_fan, breeze_rod, breeze_spawn_egg
brewer_pottery_sherd, brewing_stand, brick, brick_slab, brick_stairs, brick_wall, brown_banner, brown_bed, brown_bundle, brown_candle
brown_carpet, brown_concrete, brown_concrete_powder, brown_dye, brown_egg, brown_glazed_terracotta, brown_harness, brown_mushroom, brown_mushroom_block, brown_shulker_box
brown_stained_glass, brown_stained_glass_pane, brown_terracotta, brown_wool, brush, bubble_coral, bubble_coral_block, bubble_coral_fan, bundle, burn_pottery_sherd
bush, cactus_flower, cake, calibrated_sculk_sensor, camel_husk_spawn_egg, camel_spawn_egg, campfire, candle, carrot_on_a_stick, cartography_table
carved_pumpkin, cat_spawn_egg, cauldron, cave_spider_spawn_egg, chain_command_block, chainmail_boots, chainmail_chestplate, chainmail_helmet, chainmail_leggings, charcoal
cherry_boat, cherry_button, cherry_chest_boat, cherry_door, cherry_fence, cherry_fence_gate, cherry_hanging_sign, cherry_leaves, cherry_log, cherry_planks
cherry_pressure_plate, cherry_sapling, cherry_shelf, cherry_sign, cherry_slab, cherry_stairs, cherry_trapdoor, cherry_wood, chest_minecart, chicken
chipped_anvil, chiseled_bookshelf, chiseled_copper, chiseled_deepslate, chiseled_nether_bricks, chiseled_polished_blackstone, chiseled_quartz_block, chiseled_red_sandstone, chiseled_resin_bricks, chiseled_sandstone
chiseled_tuff, chiseled_tuff_bricks, chorus_flower, chorus_fruit, chorus_plant, clay_ball, closed_eyeblossom, coal_block, coast_armor_trim_smithing_template, cobbled_deepslate
cobbled_deepslate_slab, cobbled_deepslate_stairs, cobbled_deepslate_wall, cobblestone_slab, cobblestone_stairs, cobblestone_wall, cobweb, cocoa_beans, cod, cod_bucket
cod_spawn_egg, command_block, command_block_minecart, comparator, composter, conduit, cooked_beef, cooked_cod, cooked_rabbit, cooked_salmon
cookie, copper_axe, copper_bars, copper_boots, copper_bulb, copper_chain, copper_chest, copper_chestplate, copper_door, copper_golem_spawn_egg
copper_golem_statue, copper_grate, copper_helmet, copper_hoe, copper_horse_armor, copper_lantern, copper_leggings, copper_nautilus_armor, copper_nugget, copper_pickaxe
copper_shovel, copper_torch, copper_trapdoor, cornflower, cow_spawn_egg, cracked_deepslate_bricks, cracked_deepslate_tiles, cracked_nether_bricks, cracked_polished_blackstone_bricks, crafter
creaking_heart, creaking_spawn_egg, creeper_banner_pattern, creeper_head, creeper_spawn_egg, crimson_button, crimson_door, crimson_fence, crimson_fence_gate, crimson_fungus
crimson_hanging_sign, crimson_hyphae, crimson_nylium, crimson_planks, crimson_pressure_plate, crimson_roots, crimson_shelf, crimson_sign, crimson_slab, crimson_stairs
crimson_stem, crimson_trapdoor, cut_copper, cut_copper_slab, cut_copper_stairs, cut_red_sandstone, cut_red_sandstone_slab, cut_sandstone, cut_sandstone_slab, cyan_banner
cyan_bed, cyan_bundle, cyan_candle, cyan_carpet, cyan_concrete, cyan_concrete_powder, cyan_dye, cyan_glazed_terracotta, cyan_harness, cyan_shulker_box
cyan_stained_glass, cyan_stained_glass_pane, cyan_terracotta, cyan_wool, damaged_anvil, dandelion, danger_pottery_sherd, dark_oak_boat, dark_oak_button, dark_oak_chest_boat
dark_oak_door, dark_oak_fence, dark_oak_fence_gate, dark_oak_hanging_sign, dark_oak_leaves, dark_oak_log, dark_oak_planks, dark_oak_pressure_plate, dark_oak_sapling, dark_oak_shelf
dark_oak_sign, dark_oak_slab, dark_oak_stairs, dark_oak_trapdoor, dark_oak_wood, dark_prismarine, dark_prismarine_slab, dark_prismarine_stairs, daylight_detector, dead_brain_coral
dead_brain_coral_block, dead_brain_coral_fan, dead_bubble_coral, dead_bubble_coral_block, dead_bubble_coral_fan, dead_bush, dead_fire_coral, dead_fire_coral_block, dead_fire_coral_fan, dead_horn_coral
dead_horn_coral_block, dead_horn_coral_fan, dead_tube_coral, dead_tube_coral_block, dead_tube_coral_fan, debug_stick, decorated_pot, deepslate_brick_slab, deepslate_brick_stairs, deepslate_brick_wall
deepslate_bricks, deepslate_coal_ore, deepslate_copper_ore, deepslate_diamond_ore, deepslate_emerald_ore, deepslate_gold_ore, deepslate_iron_ore, deepslate_lapis_ore, deepslate_redstone_ore, deepslate_tile_slab
deepslate_tile_stairs, deepslate_tile_wall, deepslate_tiles, detector_rail, diamond_horse_armor, diamond_nautilus_armor, diorite_slab, diorite_stairs, diorite_wall, dirt_path
disc_fragment_5, dispenser, dolphin_spawn_egg, donkey_spawn_egg, dragon_breath, dragon_egg, dragon_head, dried_ghast, dried_kelp, dried_kelp_block
dropper, drowned_spawn_egg, dune_armor_trim_smithing_template, echo_shard, elder_guardian_spawn_egg, elytra, emerald_block, enchanted_book, enchanting_table, end_portal_frame
end_rod, end_stone_brick_slab, end_stone_brick_stairs, end_stone_brick_wall, end_stone_bricks, ender_chest, ender_dragon_spawn_egg, ender_eye, enderman_spawn_egg, endermite_spawn_egg
evoker_spawn_egg, experience_bottle, explorer_pottery_sherd, exposed_chiseled_copper, exposed_copper, exposed_copper_bars, exposed_copper_bulb, exposed_copper_chain, exposed_copper_chest, exposed_copper_door
exposed_copper_golem_statue, exposed_copper_grate, exposed_copper_lantern, exposed_copper_trapdoor, exposed_cut_copper, exposed_cut_copper_slab, exposed_cut_copper_stairs, exposed_lightning_rod, eye_armor_trim_smithing_template, fermented_spider_eye
fern, field_masoned_banner_pattern, filled_map, fire_coral, fire_coral_block, fire_coral_fan, firefly_bush, fletching_table, flow_armor_trim_smithing_template, flow_banner_pattern
flow_pottery_sherd, flower_banner_pattern, flower_pot, flowering_azalea, flowering_azalea_leaves, fox_spawn_egg, friend_pottery_sherd, frog_spawn_egg, frogspawn, furnace_minecart
ghast_spawn_egg, gilded_blackstone, glass_bottle, glass_pane, glistering_melon_slice, globe_banner_pattern, glow_berries, glow_ink_sac, glow_item_frame, glow_lichen
glow_squid_spawn_egg, glowstone_dust, goat_horn, goat_spawn_egg, golden_axe, golden_boots, golden_chestplate, golden_helmet, golden_hoe, golden_horse_armor
golden_leggings, golden_nautilus_armor, golden_pickaxe, golden_shovel, granite_slab, granite_stairs, granite_wall, gray_banner, gray_bed, gray_bundle
gray_candle, gray_carpet, gray_concrete, gray_concrete_powder, gray_dye, gray_glazed_terracotta, gray_harness, gray_shulker_box, gray_stained_glass, gray_stained_glass_pane
gray_terracotta, gray_wool, green_banner, green_bed, green_bundle, green_candle, green_carpet, green_concrete, green_concrete_powder, green_dye
green_glazed_terracotta, green_harness, green_shulker_box, green_stained_glass, green_stained_glass_pane, green_terracotta, green_wool, grindstone, guardian_spawn_egg, guster_banner_pattern
guster_pottery_sherd, hanging_roots, happy_ghast_spawn_egg, heart_of_the_sea, heart_pottery_sherd, heartbreak_pottery_sherd, heavy_core, heavy_weighted_pressure_plate, hoglin_spawn_egg, honey_block
honey_bottle, honeycomb, honeycomb_block, hopper, hopper_minecart, horn_coral, horn_coral_block, horn_coral_fan, horse_spawn_egg, host_armor_trim_smithing_template
howl_pottery_sherd, husk_spawn_egg, infested_chiseled_stone_bricks, infested_cobblestone, infested_cracked_stone_bricks, infested_deepslate, infested_mossy_stone_bricks, infested_stone, infested_stone_bricks, ink_sac
iron_bars, iron_chain, iron_door, iron_golem_spawn_egg, iron_horse_armor, iron_nautilus_armor, iron_nugget, iron_trapdoor, item_frame, jack_o_lantern
jigsaw, jukebox, jungle_boat, jungle_button, jungle_chest_boat, jungle_door, jungle_fence, jungle_fence_gate, jungle_hanging_sign, jungle_leaves
jungle_log, jungle_planks, jungle_pressure_plate, jungle_sapling, jungle_shelf, jungle_sign, jungle_slab, jungle_stairs, jungle_trapdoor, jungle_wood
kelp, knowledge_book, ladder, lapis_block, lapis_lazuli, large_amethyst_bud, large_fern, lava_bucket, leaf_litter, leather_horse_armor
lectern, lever, light, light_blue_banner, light_blue_bed, light_blue_bundle, light_blue_candle, light_blue_carpet, light_blue_concrete, light_blue_concrete_powder
light_blue_dye, light_blue_glazed_terracotta, light_blue_harness, light_blue_shulker_box, light_blue_stained_glass, light_blue_stained_glass_pane, light_blue_terracotta, light_blue_wool, light_gray_banner, light_gray_bed
light_gray_bundle, light_gray_candle, light_gray_carpet, light_gray_concrete, light_gray_concrete_powder, light_gray_dye, light_gray_glazed_terracotta, light_gray_harness, light_gray_shulker_box, light_gray_stained_glass
light_gray_stained_glass_pane, light_gray_terracotta, light_gray_wool, light_weighted_pressure_plate, lightning_rod, lilac, lily_of_the_valley, lily_pad, lime_banner, lime_bed
lime_bundle, lime_candle, lime_carpet, lime_concrete, lime_concrete_powder, lime_dye, lime_glazed_terracotta, lime_harness, lime_shulker_box, lime_stained_glass
lime_stained_glass_pane, lime_terracotta, lime_wool, lingering_potion, llama_spawn_egg, lodestone, loom, magenta_banner, magenta_bed, magenta_bundle
magenta_candle, magenta_carpet, magenta_concrete, magenta_concrete_powder, magenta_dye, magenta_glazed_terracotta, magenta_harness, magenta_shulker_box, magenta_stained_glass, magenta_stained_glass_pane
magenta_terracotta, magenta_wool, magma_cream, magma_cube_spawn_egg, mangrove_boat, mangrove_button, mangrove_chest_boat, mangrove_door, mangrove_fence, mangrove_fence_gate
mangrove_hanging_sign, mangrove_leaves, mangrove_log, mangrove_planks, mangrove_pressure_plate, mangrove_propagule, mangrove_roots, mangrove_shelf, mangrove_sign, mangrove_slab
mangrove_stairs, mangrove_trapdoor, mangrove_wood, map, medium_amethyst_bud, melon_seeds, melon_slice, milk_bucket, minecart, miner_pottery_sherd
mojang_banner_pattern, mooshroom_spawn_egg, moss_carpet, mossy_cobblestone, mossy_cobblestone_slab, mossy_cobblestone_stairs, mossy_cobblestone_wall, mossy_stone_brick_slab, mossy_stone_brick_stairs, mossy_stone_brick_wall
mourner_pottery_sherd, mud, mud_brick_slab, mud_brick_stairs, mud_brick_wall, mud_bricks, muddy_mangrove_roots, mule_spawn_egg, mushroom_stem, mushroom_stew
music_disc_11, music_disc_13, music_disc_5, music_disc_blocks, music_disc_cat, music_disc_chirp, music_disc_creator, music_disc_creator_music_box, music_disc_far, music_disc_lava_chicken
music_disc_mall, music_disc_mellohi, music_disc_otherside, music_disc_pigstep, music_disc_precipice, music_disc_relic, music_disc_stal, music_disc_strad, music_disc_tears, music_disc_wait
music_disc_ward, mutton, nautilus_shell, nautilus_spawn_egg, nether_brick, nether_brick_fence, nether_brick_slab, nether_brick_stairs, nether_brick_wall, nether_bricks
nether_gold_ore, nether_quartz_ore, nether_sprouts, nether_star, nether_wart, nether_wart_block, netherite_block, netherite_horse_armor, netherite_nautilus_armor, note_block
oak_boat, oak_button, oak_chest_boat, oak_door, oak_fence, oak_fence_gate, oak_hanging_sign, oak_pressure_plate, oak_shelf, oak_sign
oak_slab, oak_stairs, oak_trapdoor, oak_wood, observer, ocelot_spawn_egg, ochre_froglight, ominous_bottle, ominous_trial_key, open_eyeblossom
orange_banner, orange_bed, orange_bundle, orange_candle, orange_carpet, orange_concrete, orange_concrete_powder, orange_dye, orange_glazed_terracotta, orange_harness
orange_shulker_box, orange_stained_glass, orange_stained_glass_pane, orange_terracotta, orange_tulip, orange_wool, oxeye_daisy, oxidized_chiseled_copper, oxidized_copper, oxidized_copper_bars
oxidized_copper_bulb, oxidized_copper_chain, oxidized_copper_chest, oxidized_copper_door, oxidized_copper_golem_statue, oxidized_copper_grate, oxidized_copper_lantern, oxidized_copper_trapdoor, oxidized_cut_copper, oxidized_cut_copper_slab
oxidized_cut_copper_stairs, oxidized_lightning_rod, packed_mud, painting, pale_hanging_moss, pale_moss_block, pale_moss_carpet, pale_oak_boat, pale_oak_button, pale_oak_chest_boat
pale_oak_door, pale_oak_fence, pale_oak_fence_gate, pale_oak_hanging_sign, pale_oak_leaves, pale_oak_log, pale_oak_planks, pale_oak_pressure_plate, pale_oak_sapling, pale_oak_shelf
pale_oak_sign, pale_oak_slab, pale_oak_stairs, pale_oak_trapdoor, pale_oak_wood, panda_spawn_egg, parched_spawn_egg, parrot_spawn_egg, pearlescent_froglight, peony
petrified_oak_slab, phantom_membrane, phantom_spawn_egg, pig_spawn_egg, piglin_banner_pattern, piglin_brute_spawn_egg, piglin_head, piglin_spawn_egg, pillager_spawn_egg, pink_banner
pink_bed, pink_bundle, pink_candle, pink_carpet, pink_concrete, pink_concrete_powder, pink_dye, pink_glazed_terracotta, pink_harness, pink_petals
pink_shulker_box, pink_stained_glass, pink_stained_glass_pane, pink_terracotta, pink_tulip, pink_wool, piston, pitcher_plant, pitcher_pod, player_head
plenty_pottery_sherd, pointed_dripstone, poisonous_potato, polar_bear_spawn_egg, polished_andesite_slab, polished_andesite_stairs, polished_basalt, polished_blackstone_brick_slab, polished_blackstone_brick_stairs, polished_blackstone_brick_wall
polished_blackstone_bricks, polished_blackstone_button, polished_blackstone_pressure_plate, polished_blackstone_slab, polished_blackstone_stairs, polished_blackstone_wall, polished_deepslate, polished_deepslate_slab, polished_deepslate_stairs, polished_deepslate_wall
polished_diorite_slab, polished_diorite_stairs, polished_granite_slab, polished_granite_stairs, polished_tuff, polished_tuff_slab, polished_tuff_stairs, polished_tuff_wall, popped_chorus_fruit, poppy
porkchop, potion, powder_snow_bucket, powered_rail, prismarine_brick_slab, prismarine_brick_stairs, prismarine_bricks, prismarine_crystals, prismarine_shard, prismarine_slab
prismarine_stairs, prismarine_wall, prize_pottery_sherd, pufferfish, pufferfish_bucket, pufferfish_spawn_egg, pumpkin_pie, pumpkin_seeds, purple_banner, purple_bed
purple_bundle, purple_candle, purple_carpet, purple_concrete, purple_concrete_powder, purple_dye, purple_glazed_terracotta, purple_harness, purple_shulker_box, purple_stained_glass
purple_stained_glass_pane, purple_terracotta, purple_wool, purpur_block, purpur_pillar, purpur_slab, purpur_stairs, quartz, quartz_bricks, quartz_pillar
quartz_slab, quartz_stairs, rabbit, rabbit_foot, rabbit_hide, rabbit_spawn_egg, rabbit_stew, rail, raiser_armor_trim_smithing_template, ravager_spawn_egg
recovery_compass, red_banner, red_bed, red_bundle, red_candle, red_carpet, red_concrete, red_concrete_powder, red_dye, red_glazed_terracotta
red_harness, red_mushroom, red_mushroom_block, red_nether_brick_slab, red_nether_brick_stairs, red_nether_brick_wall, red_nether_bricks, red_sandstone, red_sandstone_slab, red_sandstone_stairs
red_sandstone_wall, red_shulker_box, red_stained_glass, red_stained_glass_pane, red_terracotta, red_tulip, red_wool, redstone, redstone_block, redstone_lamp
redstone_torch, reinforced_deepslate, repeater, repeating_command_block, resin_block, resin_brick, resin_brick_slab, resin_brick_stairs, resin_brick_wall, resin_bricks
resin_clump, respawn_anchor, rib_armor_trim_smithing_template, rooted_dirt, rose_bush, saddle, salmon, salmon_bucket, salmon_spawn_egg, sandstone_slab
sandstone_stairs, sandstone_wall, scaffolding, scrape_pottery_sherd, sculk, sculk_catalyst, sculk_sensor, sculk_shrieker, sculk_vein, sea_lantern
sea_pickle, seagrass, sentry_armor_trim_smithing_template, shaper_armor_trim_smithing_template, sheaf_pottery_sherd, shears, sheep_spawn_egg, shelter_pottery_sherd, short_dry_grass, short_grass
shroomlight, shulker_box, shulker_shell, shulker_spawn_egg, silence_armor_trim_smithing_template, silverfish_spawn_egg, skeleton_horse_spawn_egg, skeleton_skull, skeleton_spawn_egg, skull_banner_pattern
skull_pottery_sherd, slime_block, slime_spawn_egg, small_amethyst_bud, small_dripleaf, smoker, smooth_basalt, smooth_quartz, smooth_quartz_slab, smooth_quartz_stairs
smooth_red_sandstone, smooth_red_sandstone_slab, smooth_red_sandstone_stairs, smooth_sandstone, smooth_sandstone_slab, smooth_sandstone_stairs, smooth_stone, smooth_stone_slab, sniffer_egg, sniffer_spawn_egg
snort_pottery_sherd, snout_armor_trim_smithing_template, snow, snow_golem_spawn_egg, snowball, soul_campfire, soul_lantern, soul_torch, spawner, spider_eye
spider_spawn_egg, spire_armor_trim_smithing_template, splash_potion, sponge, spore_blossom, spruce_boat, spruce_button, spruce_chest_boat, spruce_door, spruce_fence
spruce_fence_gate, spruce_hanging_sign, spruce_pressure_plate, spruce_sapling, spruce_shelf, spruce_sign, spruce_slab, spruce_stairs, spruce_trapdoor, spruce_wood
squid_spawn_egg, sticky_piston, stone_brick_slab, stone_brick_stairs, stone_brick_wall, stone_button, stone_pressure_plate, stone_slab, stone_stairs, stonecutter
stray_spawn_egg, strider_spawn_egg, stripped_acacia_log, stripped_acacia_wood, stripped_bamboo_block, stripped_birch_log, stripped_birch_wood, stripped_cherry_log, stripped_cherry_wood, stripped_crimson_hyphae
stripped_crimson_stem, stripped_dark_oak_log, stripped_dark_oak_wood, stripped_jungle_log, stripped_jungle_wood, stripped_mangrove_log, stripped_mangrove_wood, stripped_oak_log, stripped_oak_wood, stripped_pale_oak_log
stripped_pale_oak_wood, stripped_spruce_log, stripped_spruce_wood, stripped_warped_hyphae, stripped_warped_stem, structure_block, structure_void, sunflower, suspicious_gravel, suspicious_sand
suspicious_stew, sweet_berries, tadpole_bucket, tadpole_spawn_egg, tall_dry_grass, target, test_block, test_instance_block, tide_armor_trim_smithing_template, tinted_glass
torchflower, torchflower_seeds, trader_llama_spawn_egg, trapped_chest, trial_key, trial_spawner, tripwire_hook, tropical_fish, tropical_fish_bucket, tropical_fish_spawn_egg
tube_coral, tube_coral_block, tube_coral_fan, tuff_brick_slab, tuff_brick_stairs, tuff_brick_wall, tuff_bricks, tuff_slab, tuff_stairs, tuff_wall
turtle_egg, turtle_helmet, turtle_scute, turtle_spawn_egg, twisting_vines, vault, verdant_froglight, vex_armor_trim_smithing_template, vex_spawn_egg, villager_spawn_egg
vindicator_spawn_egg, vine, wandering_trader_spawn_egg, ward_armor_trim_smithing_template, warden_spawn_egg, warped_button, warped_door, warped_fence, warped_fence_gate, warped_fungus
warped_fungus_on_a_stick, warped_hanging_sign, warped_hyphae, warped_nylium, warped_planks, warped_pressure_plate, warped_roots, warped_shelf, warped_sign, warped_slab
warped_stairs, warped_stem, warped_trapdoor, warped_wart_block, waxed_chiseled_copper, waxed_copper_bars, waxed_copper_block, waxed_copper_bulb, waxed_copper_chain, waxed_copper_chest
waxed_copper_door, waxed_copper_golem_statue, waxed_copper_grate, waxed_copper_lantern, waxed_copper_trapdoor, waxed_cut_copper, waxed_cut_copper_slab, waxed_cut_copper_stairs, waxed_exposed_chiseled_copper, waxed_exposed_copper
waxed_exposed_copper_bars, waxed_exposed_copper_bulb, waxed_exposed_copper_chain, waxed_exposed_copper_chest, waxed_exposed_copper_door, waxed_exposed_copper_golem_statue, waxed_exposed_copper_grate, waxed_exposed_copper_lantern, waxed_exposed_copper_trapdoor, waxed_exposed_cut_copper
waxed_exposed_cut_copper_slab, waxed_exposed_cut_copper_stairs, waxed_exposed_lightning_rod, waxed_lightning_rod, waxed_oxidized_chiseled_copper, waxed_oxidized_copper, waxed_oxidized_copper_bars, waxed_oxidized_copper_bulb, waxed_oxidized_copper_chain, waxed_oxidized_copper_chest
waxed_oxidized_copper_door, waxed_oxidized_copper_golem_statue, waxed_oxidized_copper_grate, waxed_oxidized_copper_lantern, waxed_oxidized_copper_trapdoor, waxed_oxidized_cut_copper, waxed_oxidized_cut_copper_slab, waxed_oxidized_cut_copper_stairs, waxed_oxidized_lightning_rod, waxed_weathered_chiseled_copper
waxed_weathered_copper, waxed_weathered_copper_bars, waxed_weathered_copper_bulb, waxed_weathered_copper_chain, waxed_weathered_copper_chest, waxed_weathered_copper_door, waxed_weathered_copper_golem_statue, waxed_weathered_copper_grate, waxed_weathered_copper_lantern, waxed_weathered_copper_trapdoor
waxed_weathered_cut_copper, waxed_weathered_cut_copper_slab, waxed_weathered_cut_copper_stairs, waxed_weathered_lightning_rod, wayfinder_armor_trim_smithing_template, weathered_chiseled_copper, weathered_copper, weathered_copper_bars, weathered_copper_bulb, weathered_copper_chain
weathered_copper_chest, weathered_copper_door, weathered_copper_golem_statue, weathered_copper_grate, weathered_copper_lantern, weathered_copper_trapdoor, weathered_cut_copper, weathered_cut_copper_slab, weathered_cut_copper_stairs, weathered_lightning_rod
weeping_vines, wet_sponge, white_banner, white_bed, white_bundle, white_candle, white_carpet, white_concrete, white_concrete_powder, white_dye
white_glazed_terracotta, white_harness, white_shulker_box, white_stained_glass, white_stained_glass_pane, white_terracotta, white_tulip, white_wool, wild_armor_trim_smithing_template, wildflowers
witch_spawn_egg, wither_rose, wither_skeleton_skull, wither_skeleton_spawn_egg, wither_spawn_egg, wolf_armor, wolf_spawn_egg, wooden_axe, wooden_hoe, wooden_pickaxe
wooden_shovel, writable_book, written_book, yellow_banner, yellow_bed, yellow_bundle, yellow_candle, yellow_carpet, yellow_concrete, yellow_concrete_powder
yellow_dye, yellow_glazed_terracotta, yellow_harness, yellow_shulker_box, yellow_stained_glass, yellow_stained_glass_pane, yellow_terracotta, yellow_wool, zoglin_spawn_egg, zombie_head
zombie_horse_spawn_egg, zombie_nautilus_spawn_egg, zombie_spawn_egg, zombie_villager_spawn_egg, zombified_piglin_spawn_egg
```

## Missing vanilla recipe output names (non-weapon/non-explosive entries)

785 missing output names are itemized below. The aggregate missing-output count above also includes restricted combat/explosive families, which are intentionally omitted.

```text
acacia_boat, acacia_button, acacia_chest_boat, acacia_door, acacia_fence, acacia_fence_gate, acacia_hanging_sign, acacia_planks, acacia_pressure_plate, acacia_shelf
acacia_sign, acacia_slab, acacia_stairs, acacia_trapdoor, acacia_wood, activator_rail, andesite_slab, andesite_stairs, andesite_wall, anvil
armor_stand, bamboo_block, bamboo_button, bamboo_chest_raft, bamboo_door, bamboo_fence, bamboo_fence_gate, bamboo_hanging_sign, bamboo_mosaic, bamboo_mosaic_slab
bamboo_mosaic_stairs, bamboo_planks, bamboo_pressure_plate, bamboo_raft, bamboo_shelf, bamboo_sign, bamboo_slab, bamboo_stairs, bamboo_trapdoor, barrel
beacon, beehive, beetroot_soup, birch_boat, birch_button, birch_chest_boat, birch_door, birch_fence, birch_fence_gate, birch_hanging_sign
birch_pressure_plate, birch_shelf, birch_sign, birch_slab, birch_stairs, birch_trapdoor, birch_wood, black_banner, black_bed, black_candle
black_carpet, black_concrete_powder, black_dye, black_harness, black_stained_glass, black_stained_glass_pane, black_terracotta, black_wool, blackstone_slab, blackstone_stairs
blackstone_wall, blast_furnace, blaze_powder, blue_banner, blue_bed, blue_candle, blue_carpet, blue_concrete_powder, blue_dye, blue_harness
blue_ice, blue_stained_glass, blue_stained_glass_pane, blue_terracotta, blue_wool, bolt_armor_trim_smithing_template, bone_block, bordure_indented_banner_pattern, brewing_stand, brick_slab
brick_stairs, brick_wall, bricks, brown_banner, brown_bed, brown_candle, brown_carpet, brown_concrete_powder, brown_dye, brown_harness
brown_stained_glass, brown_stained_glass_pane, brown_terracotta, brown_wool, brush, bundle, cake, calibrated_sculk_sensor, campfire, candle
carrot_on_a_stick, cartography_table, cauldron, cherry_boat, cherry_button, cherry_chest_boat, cherry_door, cherry_fence, cherry_fence_gate, cherry_hanging_sign
cherry_planks, cherry_pressure_plate, cherry_shelf, cherry_sign, cherry_slab, cherry_stairs, cherry_trapdoor, cherry_wood, chest_minecart, chiseled_bookshelf
chiseled_copper, chiseled_deepslate, chiseled_nether_bricks, chiseled_polished_blackstone, chiseled_quartz_block, chiseled_red_sandstone, chiseled_resin_bricks, chiseled_sandstone, chiseled_stone_bricks, chiseled_tuff
chiseled_tuff_bricks, clay, coal_block, coast_armor_trim_smithing_template, cobbled_deepslate_slab, cobbled_deepslate_stairs, cobbled_deepslate_wall, cobblestone_slab, cobblestone_stairs, cobblestone_wall
comparator, composter, conduit, cookie, copper_axe, copper_bars, copper_boots, copper_bulb, copper_chain, copper_chest
copper_chestplate, copper_door, copper_grate, copper_helmet, copper_hoe, copper_lantern, copper_leggings, copper_nugget, copper_pickaxe, copper_shovel
copper_torch, copper_trapdoor, crafter, creaking_heart, creeper_banner_pattern, crimson_button, crimson_door, crimson_fence, crimson_fence_gate, crimson_hanging_sign
crimson_hyphae, crimson_planks, crimson_pressure_plate, crimson_shelf, crimson_sign, crimson_slab, crimson_stairs, crimson_trapdoor, cut_copper, cut_copper_slab
cut_copper_stairs, cut_red_sandstone, cut_red_sandstone_slab, cut_sandstone, cut_sandstone_slab, cyan_banner, cyan_bed, cyan_candle, cyan_carpet, cyan_concrete_powder
cyan_dye, cyan_harness, cyan_stained_glass, cyan_stained_glass_pane, cyan_terracotta, cyan_wool, dark_oak_boat, dark_oak_button, dark_oak_chest_boat, dark_oak_door
dark_oak_fence, dark_oak_fence_gate, dark_oak_hanging_sign, dark_oak_planks, dark_oak_pressure_plate, dark_oak_shelf, dark_oak_sign, dark_oak_slab, dark_oak_stairs, dark_oak_trapdoor
dark_oak_wood, dark_prismarine, dark_prismarine_slab, dark_prismarine_stairs, daylight_detector, decorated_pot, deepslate_brick_slab, deepslate_brick_stairs, deepslate_brick_wall, deepslate_bricks
deepslate_tile_slab, deepslate_tile_stairs, deepslate_tile_wall, deepslate_tiles, detector_rail, diamond, diamond_block, diorite_slab, diorite_stairs, diorite_wall
dispenser, dried_ghast, dried_kelp, dried_kelp_block, dripstone_block, dropper, dune_armor_trim_smithing_template, emerald, emerald_block, enchanting_table
end_rod, end_stone_brick_slab, end_stone_brick_stairs, end_stone_brick_wall, end_stone_bricks, ender_chest, ender_eye, exposed_chiseled_copper, exposed_copper_bulb, exposed_copper_grate
exposed_cut_copper, exposed_cut_copper_slab, exposed_cut_copper_stairs, eye_armor_trim_smithing_template, fermented_spider_eye, field_masoned_banner_pattern, fletching_table, flow_armor_trim_smithing_template, flower_banner_pattern, flower_pot
furnace_minecart, glass_bottle, glass_pane, glistering_melon_slice, glow_item_frame, glowstone, gold_block, gold_nugget, golden_axe, golden_boots
golden_chestplate, golden_helmet, golden_hoe, golden_leggings, golden_pickaxe, golden_shovel, granite, granite_slab, granite_stairs, granite_wall
gray_banner, gray_bed, gray_candle, gray_carpet, gray_concrete_powder, gray_dye, gray_harness, gray_stained_glass, gray_stained_glass_pane, gray_terracotta
gray_wool, green_banner, green_bed, green_candle, green_carpet, green_concrete_powder, green_harness, green_stained_glass, green_stained_glass_pane, green_terracotta
green_wool, grindstone, heavy_weighted_pressure_plate, honey_block, honey_bottle, honeycomb_block, hopper, hopper_minecart, host_armor_trim_smithing_template, iron_bars
iron_chain, iron_door, iron_nugget, iron_trapdoor, item_frame, jack_o_lantern, jukebox, jungle_boat, jungle_button, jungle_chest_boat
jungle_door, jungle_fence, jungle_fence_gate, jungle_hanging_sign, jungle_planks, jungle_pressure_plate, jungle_shelf, jungle_sign, jungle_slab, jungle_stairs
jungle_trapdoor, jungle_wood, ladder, lapis_block, lapis_lazuli, leather, leather_horse_armor, lectern, lever, light_blue_banner
light_blue_bed, light_blue_candle, light_blue_carpet, light_blue_concrete_powder, light_blue_dye, light_blue_harness, light_blue_stained_glass, light_blue_stained_glass_pane, light_blue_terracotta, light_blue_wool
light_gray_banner, light_gray_bed, light_gray_candle, light_gray_carpet, light_gray_concrete_powder, light_gray_dye, light_gray_harness, light_gray_stained_glass, light_gray_stained_glass_pane, light_gray_terracotta
light_gray_wool, light_weighted_pressure_plate, lightning_rod, lime_banner, lime_bed, lime_candle, lime_carpet, lime_concrete_powder, lime_dye, lime_harness
lime_stained_glass, lime_stained_glass_pane, lime_terracotta, lime_wool, lodestone, loom, magenta_banner, magenta_bed, magenta_candle, magenta_carpet
magenta_concrete_powder, magenta_dye, magenta_harness, magenta_stained_glass, magenta_stained_glass_pane, magenta_terracotta, magenta_wool, magma_block, magma_cream, mangrove_boat
mangrove_button, mangrove_chest_boat, mangrove_door, mangrove_fence, mangrove_fence_gate, mangrove_hanging_sign, mangrove_planks, mangrove_pressure_plate, mangrove_shelf, mangrove_sign
mangrove_slab, mangrove_stairs, mangrove_trapdoor, mangrove_wood, map, melon, melon_seeds, minecart, mojang_banner_pattern, moss_carpet
mossy_cobblestone, mossy_cobblestone_slab, mossy_cobblestone_stairs, mossy_cobblestone_wall, mossy_stone_brick_slab, mossy_stone_brick_stairs, mossy_stone_brick_wall, mud_brick_slab, mud_brick_stairs, mud_brick_wall
mud_bricks, muddy_mangrove_roots, mushroom_stew, music_disc_5, nether_brick_fence, nether_brick_slab, nether_brick_stairs, nether_brick_wall, nether_bricks, nether_wart_block
netherite_block, note_block, oak_boat, oak_button, oak_chest_boat, oak_door, oak_fence, oak_fence_gate, oak_hanging_sign, oak_pressure_plate
oak_shelf, oak_sign, oak_slab, oak_stairs, oak_trapdoor, oak_wood, observer, orange_banner, orange_bed, orange_candle
orange_carpet, orange_concrete_powder, orange_dye, orange_harness, orange_stained_glass, orange_stained_glass_pane, orange_terracotta, orange_wool, oxidized_chiseled_copper, oxidized_copper_bulb
oxidized_copper_grate, oxidized_cut_copper, oxidized_cut_copper_slab, oxidized_cut_copper_stairs, packed_mud, painting, pale_moss_carpet, pale_oak_boat, pale_oak_button, pale_oak_chest_boat
pale_oak_door, pale_oak_fence, pale_oak_fence_gate, pale_oak_hanging_sign, pale_oak_planks, pale_oak_pressure_plate, pale_oak_shelf, pale_oak_sign, pale_oak_slab, pale_oak_stairs
pale_oak_trapdoor, pale_oak_wood, pink_banner, pink_bed, pink_candle, pink_carpet, pink_concrete_powder, pink_dye, pink_harness, pink_stained_glass
pink_stained_glass_pane, pink_terracotta, pink_wool, piston, polished_andesite_slab, polished_andesite_stairs, polished_basalt, polished_blackstone_brick_slab, polished_blackstone_brick_stairs, polished_blackstone_brick_wall
polished_blackstone_bricks, polished_blackstone_button, polished_blackstone_pressure_plate, polished_blackstone_slab, polished_blackstone_stairs, polished_blackstone_wall, polished_deepslate, polished_deepslate_slab, polished_deepslate_stairs, polished_deepslate_wall
polished_diorite_slab, polished_diorite_stairs, polished_granite_slab, polished_granite_stairs, polished_tuff, polished_tuff_slab, polished_tuff_stairs, polished_tuff_wall, powered_rail, prismarine
prismarine_brick_slab, prismarine_brick_stairs, prismarine_bricks, prismarine_slab, prismarine_stairs, prismarine_wall, pumpkin_pie, pumpkin_seeds, purple_banner, purple_bed
purple_candle, purple_carpet, purple_concrete_powder, purple_dye, purple_harness, purple_stained_glass, purple_stained_glass_pane, purple_terracotta, purple_wool, purpur_block
purpur_pillar, purpur_slab, purpur_stairs, quartz_bricks, quartz_pillar, quartz_slab, quartz_stairs, rabbit_stew, rail, raiser_armor_trim_smithing_template
recovery_compass, red_banner, red_bed, red_candle, red_carpet, red_concrete_powder, red_dye, red_harness, red_nether_brick_slab, red_nether_brick_stairs
red_nether_brick_wall, red_nether_bricks, red_sandstone, red_sandstone_slab, red_sandstone_stairs, red_sandstone_wall, red_stained_glass, red_stained_glass_pane, red_terracotta, red_wool
redstone, redstone_block, redstone_lamp, redstone_torch, repeater, resin_block, resin_brick_slab, resin_brick_stairs, resin_brick_wall, resin_bricks
resin_clump, respawn_anchor, rib_armor_trim_smithing_template, saddle, sandstone, sandstone_slab, sandstone_stairs, sandstone_wall, scaffolding, sea_lantern
sentry_armor_trim_smithing_template, shaper_armor_trim_smithing_template, shears, shulker_box, silence_armor_trim_smithing_template, skull_banner_pattern, slime_ball, slime_block, smoker, smooth_quartz_slab
smooth_quartz_stairs, smooth_red_sandstone_slab, smooth_red_sandstone_stairs, smooth_sandstone_slab, smooth_sandstone_stairs, smooth_stone_slab, snout_armor_trim_smithing_template, snow, snow_block, soul_campfire
soul_lantern, soul_torch, spire_armor_trim_smithing_template, spruce_boat, spruce_button, spruce_chest_boat, spruce_door, spruce_fence, spruce_fence_gate, spruce_hanging_sign
spruce_pressure_plate, spruce_shelf, spruce_sign, spruce_slab, spruce_stairs, spruce_trapdoor, spruce_wood, spyglass, sticky_piston, stone_brick_slab
stone_brick_stairs, stone_brick_wall, stone_button, stone_pressure_plate, stone_slab, stone_stairs, stonecutter, stripped_acacia_wood, stripped_birch_wood, stripped_cherry_wood
stripped_crimson_hyphae, stripped_dark_oak_wood, stripped_jungle_wood, stripped_mangrove_wood, stripped_oak_wood, stripped_pale_oak_wood, stripped_spruce_wood, stripped_warped_hyphae, suspicious_stew, target
tide_armor_trim_smithing_template, tinted_glass, trapped_chest, tripwire_hook, tuff_brick_slab, tuff_brick_stairs, tuff_brick_wall, tuff_bricks, tuff_slab, tuff_stairs
tuff_wall, turtle_helmet, vex_armor_trim_smithing_template, ward_armor_trim_smithing_template, warped_button, warped_door, warped_fence, warped_fence_gate, warped_fungus_on_a_stick, warped_hanging_sign
warped_hyphae, warped_planks, warped_pressure_plate, warped_shelf, warped_sign, warped_slab, warped_stairs, warped_trapdoor, waxed_chiseled_copper, waxed_copper_bars
waxed_copper_block, waxed_copper_bulb, waxed_copper_chain, waxed_copper_chest, waxed_copper_door, waxed_copper_golem_statue, waxed_copper_grate, waxed_copper_lantern, waxed_copper_trapdoor, waxed_cut_copper
waxed_cut_copper_slab, waxed_cut_copper_stairs, waxed_exposed_chiseled_copper, waxed_exposed_copper, waxed_exposed_copper_bars, waxed_exposed_copper_bulb, waxed_exposed_copper_chain, waxed_exposed_copper_chest, waxed_exposed_copper_door, waxed_exposed_copper_golem_statue
waxed_exposed_copper_grate, waxed_exposed_copper_lantern, waxed_exposed_copper_trapdoor, waxed_exposed_cut_copper, waxed_exposed_cut_copper_slab, waxed_exposed_cut_copper_stairs, waxed_exposed_lightning_rod, waxed_lightning_rod, waxed_oxidized_chiseled_copper, waxed_oxidized_copper
waxed_oxidized_copper_bars, waxed_oxidized_copper_bulb, waxed_oxidized_copper_chain, waxed_oxidized_copper_chest, waxed_oxidized_copper_door, waxed_oxidized_copper_golem_statue, waxed_oxidized_copper_grate, waxed_oxidized_copper_lantern, waxed_oxidized_copper_trapdoor, waxed_oxidized_cut_copper
waxed_oxidized_cut_copper_slab, waxed_oxidized_cut_copper_stairs, waxed_oxidized_lightning_rod, waxed_weathered_chiseled_copper, waxed_weathered_copper, waxed_weathered_copper_bars, waxed_weathered_copper_bulb, waxed_weathered_copper_chain, waxed_weathered_copper_chest, waxed_weathered_copper_door
waxed_weathered_copper_golem_statue, waxed_weathered_copper_grate, waxed_weathered_copper_lantern, waxed_weathered_copper_trapdoor, waxed_weathered_cut_copper, waxed_weathered_cut_copper_slab, waxed_weathered_cut_copper_stairs, waxed_weathered_lightning_rod, wayfinder_armor_trim_smithing_template, weathered_chiseled_copper
weathered_copper_bulb, weathered_copper_grate, weathered_cut_copper, weathered_cut_copper_slab, weathered_cut_copper_stairs, wheat, white_banner, white_bed, white_candle, white_carpet
white_concrete_powder, white_dye, white_harness, white_stained_glass, white_stained_glass_pane, white_terracotta, white_wool, wild_armor_trim_smithing_template, wolf_armor, wooden_axe
wooden_hoe, wooden_pickaxe, wooden_shovel, writable_book, yellow_banner, yellow_bed, yellow_candle, yellow_carpet, yellow_concrete_powder, yellow_dye
yellow_harness, yellow_stained_glass, yellow_stained_glass_pane, yellow_terracotta, yellow_wool
```

## Status of work in this audit pass

- [x] Add physical chicken egg drops.
- [x] Save dropped item positions/counts with the world and restore them when the world loads.
- [x] Correct sugar-cane shoreline adjacency; the existing deterministic generation test passes after the fix.
- [x] Remove the duplicate flint-and-steel recipe found in the previous CI run.
- [x] Compare block, item, and recipe names against Java 1.21.11 data.
- [ ] Full vanilla block/item/recipe parity.
- [ ] Full vanilla loot-table and acquisition parity.
- [ ] Full 1.21.11 entity, mount, equipment, and status-effect parity.
- [ ] Full behaviour parity for all registered blocks and items.

**Conclusion:** Unstablecraft is not close to full Java 1.21.11 content parity yet. This report records the actual gap rather than treating registry entries as completed gameplay.
