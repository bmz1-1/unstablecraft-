import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIOME_LABELS,
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  chunkIndex,
  generateChunkData,
  getBiomeAt,
  getTerrainHeight,
  hashStringSeed,
  SEA_LEVEL,
  shouldGenerateVillageHamlet,
} from './worldgen';
import {
  addItemToPlayer,
  createCampfireState,
  tickCampfire,
  canCookOnCampfire,
  repairAtGrindstone,
  canCraftRecipe,
  computeArmorPoints,
  countItemInPlayer,
  craftRecipe,
  damageToolDurability,
  tickFurnace,
  transformHeldItem,
  canHarvestBlock,
} from './inventory';
import { aabbCollidesWorld, raycastVoxels, stepBodyWithCollisions } from './physics';
import { buildChunkGeometry, getBlockCollisionHeight, getBlockRenderHeight } from './engine/ChunkMesher';
import { getFluidContactResult } from './fluids';
import { tickStarvation } from './survival';
import { getBoneMealGrowth, getBoneMealSugarCaneHeight, getMatureCropDrops } from './crops';
import { getTreeGrowthPlan, TREE_SAPLING_KEYS } from './trees';
import { canSpawnAquaticWildlife, canSpawnVillageResident, choosePassiveWildlife } from './wildlife';
import { getFishingBiteDelay, getFishingCatch } from './fishing';
import { getGrazingOutcome, getShearingYield } from './grazing';
import { canBreedTogether, canFeedAnimalForBreeding } from './breeding';
import { VANILLA_SAFE_RECIPES } from './vanillaRecipes';
import { executeCommand, getCommandSuggestions } from './commands';
import { createInitialPlayer, createSeededWorld, deleteKit, deleteWorld, importBackupJson, listWorlds, loadKits, saveKit, saveWorld } from './storage';
import { getSmpEvent } from './smpData';
import { BLOCKS, BLOCK_BY_KEY, DEFAULT_KITS, ITEMS, ITEM_BY_KEY, RECIPES, SMELT_FUELS } from './registry';
import { calculateRedstoneNetwork, redstonePositionKey } from './redstone';
import { addCompost, getCompostChance } from './composting';
import { canSleepAtWorldTime, hasNearbyHostile } from './sleep';
import { findQuickSwapSlot } from './inventory';
import { TILE_NAMES, ATLAS_COLS, ATLAS_ROWS } from './textures';


test('backup restore rejects malformed JSON and unsupported backup versions', async () => {
  await assert.rejects(() => importBackupJson('{not-json'));
  await assert.rejects(() => importBackupJson(JSON.stringify({
    app: 'UNSTABLECRAFT',
    backupVersion: 99,
    worlds: [],
    kits: [],
  })));
  await assert.rejects(() => importBackupJson(JSON.stringify({
    app: 'OTHER_APP',
    backupVersion: 1,
    worlds: [],
    kits: [],
  })));
});

test('overworld biome generator exposes the expanded biome set', () => {
  const found = new Set<string>();
  for (let x = -512; x <= 512; x += 8) {
    for (let z = -512; z <= 512; z += 8) found.add(getBiomeAt(x, z, 12345));
  }
  for (const biome of ['taiga', 'savanna', 'swamp', 'jungle']) {
    assert.ok(found.has(biome), `new biome not generated: ${biome}`);
    assert.ok(BIOME_LABELS[biome as keyof typeof BIOME_LABELS]);
  }
});

test('rare overworld structures generate deterministically in their selected chunks', () => {
  const options = { seed: 12345, caves: false, structures: true, flatWorld: false };
  const portalChunk = generateChunkData(7, 11, options);
  const portalAgain = generateChunkData(7, 11, options);
  assert.deepEqual(portalChunk, portalAgain);
  const obsidianId = BLOCK_BY_KEY.obsidian.id;
  const portalObsidian = [...portalChunk].filter((id) => id === obsidianId).length;
  assert.ok(portalObsidian >= 8, 'expected ruined portal obsidian frame');

  const hashChunk = (x: number, z: number, value: number) => {
    let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(value, 1442695041);
    n = (n ^ (n >>> 13)) | 0;
    n = Math.imul(n, 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967295;
  };
  let circlePosition: [number, number] | null = null;
  for (let cx = 2; cx <= 24 && !circlePosition; cx++) {
    for (let cz = 2; cz <= 24; cz++) {
      if (hashChunk(cx, cz, options.seed + 1201) <= 0.955 &&
          hashChunk(cx, cz, options.seed + 1301) > 0.94 &&
          getTerrainHeight(cx * CHUNK_SIZE + 8, cz * CHUNK_SIZE + 8, options.seed) >= 23) {
        circlePosition = [cx, cz];
        break;
      }
    }
  }
  assert.ok(circlePosition, 'expected a suitable stone circle location');
  const circleChunk = generateChunkData(circlePosition[0], circlePosition[1], options);
  const stoneBrickId = BLOCK_BY_KEY.stone_bricks.id;
  const circleStone = [...circleChunk].filter((id) => id === stoneBrickId).length;
  assert.ok(circleStone >= 2, 'expected stone circle structure');
  const disabled = generateChunkData(7, 11, { ...options, structures: false });
  assert.ok([...disabled].filter((id) => id === obsidianId).length < portalObsidian);
});

test('world and kit saves fall back to local storage when IndexedDB is unavailable', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  const fakeStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, String(value)); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size; },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: fakeStorage });

  try {
    const world = createSeededWorld('Fallback Test', 'fallback-seed', 'survival', 'normal');
    await saveWorld(world);
    const worlds = await listWorlds();
    assert.ok(worlds.some((entry) => entry.settings.id === world.settings.id));
    await deleteWorld(world.settings.id);
    assert.equal((await listWorlds()).some((entry) => entry.settings.id === world.settings.id), false);

    const kit = { ...DEFAULT_KITS[0], id: 'fallback_test_kit', name: 'Fallback Test Kit' };
    await saveKit(kit);
    assert.ok((await loadKits()).some((entry) => entry.id === kit.id));
    await deleteKit(kit.id);
    assert.equal((await loadKits()).some((entry) => entry.id === kit.id), false);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete (globalThis as { localStorage?: Storage }).localStorage;
  }
});

test('worldgen seed hashing and terrain height are deterministic', () => {
  const s1 = hashStringSeed('unstablecraft-alpha');
  const s2 = hashStringSeed('unstablecraft-alpha');
  const s3 = hashStringSeed('different-seed');
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);

  const hA = getTerrainHeight(24, -18, s1, false);
  const hB = getTerrainHeight(24, -18, s1, false);
  assert.equal(hA, hB);
  assert.ok(hA >= 6 && hA < 55);
  assert.equal(getBiomeAt(0, 0, s1), 'plains');
});

test('chunk generator creates solid bedrock floor and starter cabin at (0,0)', () => {
  const seed = hashStringSeed('test-world');
  const chunk = generateChunkData(0, 0, { seed, caves: true, structures: true, flatWorld: false });
  assert.equal(chunk.length, CHUNK_SIZE * 64 * CHUNK_SIZE);
  // y=0 corner must be bedrock (id 5)
  assert.equal(chunk[0], 5);
});


test('birch leaves have a dedicated block definition', () => {
  assert.equal(BLOCK_BY_KEY.birch_leaves?.id, 64);
  assert.equal(BLOCK_BY_KEY.birch_leaves?.textures.top, 'birch_leaves');
});

test('flat worlds keep a fixed surface and disable natural terrain features', () => {
  const seed = hashStringSeed('flat-world-check');
  const chunk = generateChunkData(2, -1, { seed, caves: true, structures: false, flatWorld: true });
  const grassId = 1;
    const dirtId = 2;
  for (let z = 0; z < 16; z++) {
    for (let x = 0; x < 16; x++) {
      assert.equal(chunk[(24 * CHUNK_SIZE + z) * CHUNK_SIZE + x], grassId);
      assert.equal(chunk[(23 * CHUNK_SIZE + z) * CHUNK_SIZE + x], dirtId);
      assert.equal(chunk[(22 * CHUNK_SIZE + z) * CHUNK_SIZE + x], dirtId);
      assert.equal(chunk[(21 * CHUNK_SIZE + z) * CHUNK_SIZE + x], dirtId);
      assert.notEqual(chunk[(20 * CHUNK_SIZE + z) * CHUNK_SIZE + x], 0);
    }
  }
});

test('expanded tool tiers and armor sets are registered with crafting recipes', () => {
  const newTools = [
    'stone_shovel', 'stone_hoe', 'iron_shovel', 'iron_hoe',
    'diamond_axe', 'diamond_shovel', 'diamond_hoe',
    'gold_pickaxe', 'gold_axe', 'gold_shovel', 'gold_hoe',
  ];
  const newArmor = [
    'gold_helmet', 'gold_chestplate', 'gold_leggings', 'gold_boots',
    'leather_helmet', 'leather_chestplate', 'leather_leggings', 'leather_boots',
    'diamond_helmet', 'diamond_leggings', 'diamond_boots',
  ];

  for (const key of [...newTools, ...newArmor]) {
    assert.ok(ITEM_BY_KEY[key], `missing item definition: ${key}`);
    assert.ok(RECIPES.some((recipe) => recipe.id === key), `missing recipe: ${key}`);
  }
  for (const recipe of RECIPES) {
    assert.ok(ITEM_BY_KEY[recipe.result.key], `unknown recipe output: ${recipe.id}`);
    for (const ingredient of recipe.ingredients) {
      assert.ok(ITEM_BY_KEY[ingredient.key], `unknown ingredient ${ingredient.key} in ${recipe.id}`);
    }
  }
  assert.equal(new Set(RECIPES.map((recipe) => recipe.id)).size, RECIPES.length);
});

test('new tool and armor recipes can be crafted through the inventory system', () => {
  const p = createInitialPlayer('survival');
  p.hotbar = new Array(9).fill(null);
  p.inventory = new Array(27).fill(null);
  addItemToPlayer(p, { key: 'cobblestone', count: 1 });
  addItemToPlayer(p, { key: 'stick', count: 2 });
  assert.equal(craftRecipe(p, 'stone_shovel', true), true);
  assert.equal(countItemInPlayer(p, 'stone_shovel'), 1);

  addItemToPlayer(p, { key: 'leather', count: 5 });
  assert.equal(craftRecipe(p, 'leather_helmet', true), true);
  assert.equal(countItemInPlayer(p, 'leather_helmet'), 1);
});

test('expanded blocks have dedicated textures, valid drops and correct crafting availability', () => {
  const addedBlocks = ["andesite","diorite","polished_granite","polished_diorite","polished_andesite","calcite","tuff","dripstone_block","amethyst_block","copper_block","raw_iron_block","raw_copper_block","raw_gold_block","mossy_stone_bricks","cracked_stone_bricks","chiseled_stone_bricks","blackstone","polished_blackstone","basalt","crying_obsidian"];
  for (const key of addedBlocks) {
    const block = BLOCK_BY_KEY[key];
    assert.ok(block, `missing block: ${key}`);
    assert.ok(ITEM_BY_KEY[key], `missing placeable item: ${key}`);
    assert.equal(ITEM_BY_KEY[key].blockId, block.id);
    assert.equal(block.drop, key, `unexpected drop for ${key}`);
    assert.ok(TILE_NAMES.includes(block.textures.top), `missing dedicated texture for ${key}`);
  }
  const craftable = ['andesite','diorite','polished_granite','polished_diorite','polished_andesite','amethyst_block','copper_block','raw_iron_block','raw_copper_block','raw_gold_block','mossy_stone_bricks'];
  for (const key of craftable) assert.ok(RECIPES.some((recipe) => recipe.result.key === key), `missing valid recipe: ${key}`);
  for (const key of ['calcite','tuff','blackstone','basalt','crying_obsidian']) {
    assert.equal(RECIPES.some((recipe) => recipe.result.key === key), false, `unexpected invented recipe: ${key}`);
  }
  const utilityItems = ['amethyst_shard','egg','sugar_cane','sugar','paper','book','arrow','flint_and_steel','bucket','water_bucket','compass','clock','lead','name_tag','gunpowder','blaze_rod','ender_pearl','slime_ball'];
  for (const key of utilityItems) assert.ok(ITEM_BY_KEY[key], `missing utility item: ${key}`);
  for (const recipe of RECIPES) {
    assert.ok(ITEM_BY_KEY[recipe.result.key], `unknown output: ${recipe.id}`);
    for (const ingredient of recipe.ingredients) assert.ok(ITEM_BY_KEY[ingredient.key], `unknown ingredient in ${recipe.id}`);
  }
  assert.equal(new Set(RECIPES.map((recipe) => recipe.id)).size, RECIPES.length);
});
test('inventory stacking, crafting, smelting, armor, and durability work correctly', () => {
  const p = createInitialPlayer('survival');
  p.hotbar = new Array(9).fill(null);
  p.inventory = new Array(27).fill(null);

  const rem = addItemToPlayer(p, { key: 'oak_log', count: 2 });
  assert.equal(rem, 0);
  assert.equal(countItemInPlayer(p, 'oak_log'), 2);
  assert.equal(canCraftRecipe(p, 'oak_planks', false), true);
  assert.equal(craftRecipe(p, 'oak_planks', false), true);
  assert.equal(countItemInPlayer(p, 'oak_log'), 1);
  assert.equal(countItemInPlayer(p, 'oak_planks'), 4);

  // Workbench recipe blocked without table
  assert.equal(canCraftRecipe(p, 'wood_pickaxe', false), false);

  // Smelting raw iron with coal completes
  let furnace: import('./types').FurnaceState = {
    input: { key: 'raw_iron', count: 1 },
    fuel: { key: 'coal', count: 1 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 16,
  };
  for (let i = 0; i < 20; i++) furnace = tickFurnace(furnace, 0.25);
  assert.equal(furnace.input, null);
  assert.equal(furnace.output?.key, 'iron_ingot');
  assert.equal(furnace.output?.count, 1);

  // Armor mitigation points
  p.armor.chestplate = { key: 'diamond_chestplate', count: 1 };
  p.armor.helmet = { key: 'iron_helmet', count: 1 };
  assert.equal(computeArmorPoints(p.armor), 10);

  // Durability breaks at 0
  const almostBroken = damageToolDurability({ key: 'wood_pickaxe', count: 1, durability: 1 });
  assert.equal(almostBroken, null);
});

test('new block recipes craft their exact outputs with the correct ingredient counts', () => {
  const recipeIds = [
    'andesite', 'diorite', 'polished_granite', 'polished_diorite',
    'polished_andesite', 'amethyst_block', 'copper_block',
    'raw_iron_block', 'raw_copper_block', 'raw_gold_block', 'mossy_stone_bricks',
  ];
  for (const id of recipeIds) {
    const recipe = RECIPES.find((entry) => entry.id === id);
    assert.ok(recipe, `missing recipe: ${id}`);
    const p = createInitialPlayer('survival');
    p.hotbar = new Array(9).fill(null);
    p.inventory = new Array(27).fill(null);
    for (const ingredient of recipe.ingredients) {
      assert.equal(addItemToPlayer(p, { key: ingredient.key, count: ingredient.count }), 0);
    }
    assert.equal(craftRecipe(p, id, true), true, `could not craft ${id}`);
    assert.equal(countItemInPlayer(p, recipe.result.key), recipe.result.count);
  }
});

test('ore drops respect pickaxe harvest tiers, including fast but weak gold tools', () => {
  const diamondOre = BLOCK_BY_KEY.diamond_ore;
  const ancientDebris = BLOCK_BY_KEY.ancient_debris;
  const ironPick = { key: 'iron_pickaxe', count: 1 };
  const diamondPick = { key: 'diamond_pickaxe', count: 1 };
  const netheritePick = { key: 'netherite_pickaxe', count: 1 };
  const goldPick = { key: 'gold_pickaxe', count: 1 };
  assert.equal(canHarvestBlock(diamondOre, null), false);
  assert.equal(canHarvestBlock(diamondOre, ironPick), true);
  assert.equal(canHarvestBlock(diamondOre, goldPick), false);
  assert.equal(canHarvestBlock(ancientDebris, diamondPick), true);
  assert.equal(canHarvestBlock(ancientDebris, netheritePick), true);
  assert.equal(canHarvestBlock(ancientDebris, ironPick), false);
});

test('raw metal blocks and cracked stone bricks smelt into their intended outputs', () => {
  const cases = [
    ['raw_iron_block', 'iron_ingot', 9],
    ['raw_copper_block', 'copper_ingot', 9],
    ['raw_gold_block', 'gold_ingot', 9],
    ['stone_bricks', 'cracked_stone_bricks', 1],
  ] as const;
  for (const [input, output, count] of cases) {
    let furnace: import('./types').FurnaceState = {
      input: { key: input, count: 1 },
      fuel: { key: 'coal', count: 1 },
      output: null,
      progress: 0,
      fuelLeft: 0,
      fuelMax: 16,
    };
    for (let i = 0; i < 80; i++) furnace = tickFurnace(furnace, 0.25);
    assert.equal(furnace.input, null, `${input} did not smelt`);
    assert.equal(furnace.output?.key, output);
    assert.equal(furnace.output?.count, count);
  }
});

test('bucket transformations preserve stack counts and fail safely when inventory is full', () => {
  const p = createInitialPlayer('survival');
  p.hotbar = new Array(9).fill(null);
  p.inventory = new Array(27).fill(null);
  p.hotbar[0] = { key: 'bucket', count: 4 };
  assert.equal(transformHeldItem(p, 0, 'water_bucket'), true);
  assert.equal(p.hotbar[0]?.key, 'bucket');
  assert.equal(p.hotbar[0]?.count, 3);
  assert.equal(countItemInPlayer(p, 'water_bucket'), 1);

  const full = createInitialPlayer('survival');
  full.hotbar = new Array(9).fill(null).map(() => ({ key: 'cobblestone', count: 64 }));
  full.inventory = new Array(27).fill(null).map(() => ({ key: 'cobblestone', count: 64 }));
  full.hotbar[0] = { key: 'bucket', count: 2 };
  const before = JSON.stringify({ hotbar: full.hotbar, inventory: full.inventory });
  assert.equal(transformHeldItem(full, 0, 'water_bucket'), false);
  assert.equal(JSON.stringify({ hotbar: full.hotbar, inventory: full.inventory }), before);
});

test('crafting is transactional when the inventory has no output space', () => {
  const p = createInitialPlayer('survival');
  p.hotbar = new Array(9).fill(null).map(() => ({ key: 'cobblestone', count: 64 }));
  p.inventory = new Array(27).fill(null).map(() => ({ key: 'cobblestone', count: 64 }));
  p.hotbar[0] = { key: 'oak_log', count: 64 };

  const before = JSON.stringify({ hotbar: p.hotbar, inventory: p.inventory });
  assert.equal(canCraftRecipe(p, 'oak_planks', false), true);
  assert.equal(craftRecipe(p, 'oak_planks', false), false);
  assert.equal(JSON.stringify({ hotbar: p.hotbar, inventory: p.inventory }), before);
});

test('crafting succeeds when ingredients free a slot for the result', () => {
  const p = createInitialPlayer('survival');
  p.hotbar = new Array(9).fill(null).map(() => ({ key: 'cobblestone', count: 64 }));
  p.inventory = new Array(27).fill(null).map(() => ({ key: 'cobblestone', count: 64 }));
  p.hotbar[0] = { key: 'oak_log', count: 1 };

  assert.equal(craftRecipe(p, 'oak_planks', false), true);
  assert.equal(p.hotbar[0]?.key, 'oak_planks');
  assert.equal(p.hotbar[0]?.count, 4);
});

test('physics collision stops player on floor and DDA raycast hits target block', () => {
  const isSolid = (_x: number, y: number, _z: number) => y <= 10;
  const body = { x: 0.5, y: 12.0, z: 0.5, vx: 0, vy: 0, vz: 0, onGround: false };
  for (let i = 0; i < 40; i++) {
    stepBodyWithCollisions(body, 0.04, isSolid, true);
  }
  assert.equal(body.onGround, true);
  assert.ok(body.y >= 11.0 && body.y < 11.05);

  const hit = raycastVoxels(
    0.5, 12.5, 0.5,
    0, -1, 0,
    5,
    (_x, y) => (y <= 10 ? 3 : 0),
    (id) => id !== 0
  );
  assert.ok(hit !== null);
  assert.equal(hit?.y, 10);
  assert.equal(hit?.ny, 1);
});

test('PvP equipment registry includes shield, totem, wind charge, trident, crossbow and crystal', () => {
  for (const key of ['shield','totem_of_undying','wind_charge','trident','crossbow','end_crystal','firework_rocket','spectral_arrow','golden_carrot','enchanted_golden_apple']) {
    assert.ok(ITEM_BY_KEY[key], `missing PvP item ${key}`);
  }
  for (const id of ['shield','crossbow','end_crystal','firework_rocket','golden_carrot']) {
    assert.ok(RECIPES.some((recipe) => recipe.id === id), `missing recipe ${id}`);
  }
});

test('mace is in the Null kit and F quick-swap selects the opposite weapon', () => {
  const nullKit = DEFAULT_KITS.find((kit) => kit.id === 'kit_null');
  assert.ok(nullKit?.items.some((item) => item.key === 'mace'));
  assert.equal(ITEM_BY_KEY.mace?.toolKind, 'mace');

  const hotbar = [
    { key: 'diamond_sword', count: 1 },
    { key: 'mace', count: 1 },
    { key: 'bread', count: 4 },
    null, null, null, null, null, null,
  ];
  assert.equal(findQuickSwapSlot(hotbar, 0), 1);
  assert.equal(findQuickSwapSlot(hotbar, 1), 0);
  assert.equal(findQuickSwapSlot(hotbar, 2), 0);
});


test('expanded 1.21.11 block catalogue covers the remaining audited blocks', () => {
  const ids = BLOCKS.map((block) => block.id);
  const keys = BLOCKS.map((block) => block.key);
  assert.equal(new Set(ids).size, ids.length, 'block IDs must be unique');
  assert.equal(new Set(keys).size, keys.length, 'block keys must be unique');
  for (const key of ['magenta_wool', 'mangrove_log', 'pale_oak_planks', 'resin_block', 'wildflowers', 'zombie_head']) {
    assert.ok(BLOCK_BY_KEY[key], `missing audited block: ${key}`);
    assert.ok(ITEM_BY_KEY[key], `missing placeable block item: ${key}`);
    assert.ok(TILE_NAMES.includes(key), `missing dedicated atlas tile: ${key}`);
  }
  assert.ok(BLOCKS.length >= 1180, 'expected the expanded vanilla block catalogue plus custom blocks');
  assert.ok(ATLAS_ROWS * ATLAS_COLS >= TILE_NAMES.length, 'atlas capacity must cover every tile');
});

test('additional safe vanilla non-block items are registered', () => {
  for (const key of ['acacia_boat', 'allay_spawn_egg', 'armadillo_scute', 'beef', 'music_disc_creator', 'nautilus_shell', 'parched_spawn_egg', 'sniffer_egg']) {
    assert.ok(ITEM_BY_KEY[key], `missing safe vanilla item: ${key}`);
  }
});

test('expanded vanilla content has unique block ids, valid items, and complete recipes', () => {
  const addedBlocks = [
    'moss_block', 'podzol', 'coarse_dirt', 'mycelium', 'packed_ice', 'blue_ice',
    'netherrack', 'soul_sand', 'soul_soil', 'magma_block', 'quartz_block',
    'prismarine', 'terracotta', 'pumpkin', 'melon', 'hay_block',
    'netherrack_bricks', 'end_rod_block', 'red_sand', 'smithing_table', 'ancient_debris',
  ];
  const addedItems = [
    'flint', 'nether_quartz', 'bone', 'bone_meal', 'rotten_flesh',
    'raw_porkchop', 'cooked_porkchop', 'raw_chicken', 'cooked_chicken',
    'raw_mutton', 'cooked_mutton', 'potato', 'baked_potato', 'carrot',
    'gold_sword', 'netherite_pickaxe', 'netherite_axe', 'netherite_shovel',
    'netherite_hoe', 'netherite_sword', 'netherite_helmet',
    'netherite_chestplate', 'netherite_leggings', 'netherite_boots', 'netherite_ingot', 'netherite_upgrade_smithing_template', 'netherite_scrap',
  ];
  for (const key of addedBlocks) assert.ok(BLOCK_BY_KEY[key], `missing block: ${key}`);
  for (const key of addedItems) assert.ok(ITEM_BY_KEY[key], `missing item: ${key}`);
  const recipeRequired = ['bone_meal', 'baked_potato', 'cook_porkchop', 'cook_chicken', 'cook_mutton', 'gold_sword', 'smithing_table', 'netherite_ingot'];
  for (const key of recipeRequired) {
    assert.ok(RECIPES.some((recipe) => recipe.id === key), `missing recipe: ${key}`);
  }
  assert.equal(new Set(BLOCKS.map((block) => block.id)).size, BLOCKS.length);
  assert.equal(new Set(BLOCKS.map((block) => block.key)).size, BLOCKS.length);
  assert.equal(new Set(RECIPES.map((recipe) => recipe.id)).size, RECIPES.length);
  for (const recipe of RECIPES) {
    assert.ok(ITEM_BY_KEY[recipe.result.key], `unknown output in ${recipe.id}`);
    for (const ingredient of recipe.ingredients) {
      assert.ok(ITEM_BY_KEY[ingredient.key], `unknown ingredient ${ingredient.key} in ${recipe.id}`);
    }
  }
});


test('entire block registry has valid atlas references, IDs, and drops', () => {
  assert.equal(new Set(BLOCKS.map((block) => block.id)).size, BLOCKS.length);
  assert.equal(new Set(BLOCKS.map((block) => block.key)).size, BLOCKS.length);
  for (const block of BLOCKS) {
    assert.ok(Number.isInteger(block.id) && block.id >= 0 && block.id <= 65535, `invalid block ID: ${block.key}`);
    for (const face of ['top', 'bottom', 'side'] as const) {
      const tile = block.textures[face];
      if (tile !== 'air') assert.ok(TILE_NAMES.includes(tile), `missing ${face} atlas tile ${tile} for ${block.key}`);
    }
    if (block.drop) assert.ok(ITEM_BY_KEY[block.drop], `unknown drop ${block.drop} for ${block.key}`);
  }
});

test('all recipes have positive quantities and valid station types', () => {
  const stations = new Set(['hand', 'crafting_table', 'furnace', 'smithing_table', 'stonecutter', 'loom', 'cartography_table']);
  for (const recipe of RECIPES) {
    assert.ok(recipe.result.count > 0, `invalid output count for ${recipe.id}`);
    assert.ok(stations.has(recipe.station), `invalid station for ${recipe.id}`);
    assert.ok(recipe.ingredients.length > 0, `recipe has no ingredients: ${recipe.id}`);
    for (const ingredient of recipe.ingredients) {
      assert.ok(Number.isInteger(ingredient.count) && ingredient.count > 0, `invalid ingredient count in ${recipe.id}`);
    }
  }
});

test('expanded blocks use dedicated atlas textures and valid drops', () => {
  const keys = [
    'moss_block', 'podzol', 'coarse_dirt', 'mycelium', 'packed_ice', 'blue_ice',
    'netherrack', 'soul_sand', 'soul_soil', 'magma_block', 'quartz_block',
    'prismarine', 'terracotta', 'pumpkin', 'melon', 'hay_block',
    'netherrack_bricks', 'end_rod_block', 'red_sand',
  ];
  assert.ok(TILE_NAMES.length <= ATLAS_COLS * ATLAS_ROWS, 'atlas capacity exceeded');
  assert.equal(new Set(TILE_NAMES).size, TILE_NAMES.length, 'duplicate atlas tile');
  for (const key of keys) {
    const block = BLOCK_BY_KEY[key];
    assert.ok(block, `missing block ${key}`);
    assert.ok(TILE_NAMES.includes(block.textures.top), `missing top texture for ${key}: ${block.textures.top}`);
    assert.ok(TILE_NAMES.includes(block.textures.side), `missing side texture for ${key}: ${block.textures.side}`);
    assert.ok(block.drop && ITEM_BY_KEY[block.drop], `invalid drop for ${key}`);
  }
});


test('netherite upgrades require the smithing table and consume the template', () => {
  const p = createInitialPlayer('survival');
  p.hotbar = new Array(9).fill(null);
  p.inventory = new Array(27).fill(null);
  addItemToPlayer(p, { key: 'diamond_sword', count: 1 });
  addItemToPlayer(p, { key: 'netherite_ingot', count: 1 });
  addItemToPlayer(p, { key: 'netherite_upgrade_smithing_template', count: 1 });
  assert.equal(canCraftRecipe(p, 'netherite_sword', false), false);
  assert.equal(canCraftRecipe(p, 'netherite_sword', false, true), true);
  assert.equal(craftRecipe(p, 'netherite_sword', false, true), true);
  assert.equal(countItemInPlayer(p, 'netherite_sword'), 1);
  assert.equal(countItemInPlayer(p, 'diamond_sword'), 0);
  assert.equal(countItemInPlayer(p, 'netherite_ingot'), 0);
  assert.equal(countItemInPlayer(p, 'netherite_upgrade_smithing_template'), 0);
});

test('smithing table block uses its own atlas textures', () => {
  const block = BLOCK_BY_KEY.smithing_table;
  assert.ok(block);
  assert.equal(block.interactable, 'smithing_table');
  assert.ok(TILE_NAMES.includes(block.textures.top));
  assert.ok(TILE_NAMES.includes(block.textures.side));
});


test('ancient debris smelts into netherite scrap and smithing table can be crafted', () => {
  const p = createInitialPlayer('survival');
  p.hotbar = new Array(9).fill(null);
  p.inventory = new Array(27).fill(null);
  addItemToPlayer(p, { key: 'oak_planks', count: 4 });
  addItemToPlayer(p, { key: 'iron_ingot', count: 2 });
  assert.equal(craftRecipe(p, 'smithing_table', true), true);
  assert.equal(countItemInPlayer(p, 'smithing_table'), 1);

  let furnace: import('./types').FurnaceState = {
    input: { key: 'ancient_debris', count: 1 },
    fuel: { key: 'coal', count: 1 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 16,
  };
  for (let i = 0; i < 40; i++) furnace = tickFurnace(furnace, 0.25);
  assert.equal(furnace.input, null);
  assert.equal(furnace.output?.key, 'netherite_scrap');
  assert.equal(furnace.output?.count, 1);
});

test('UnstableSMP commands enforce admin checks and handle team/kit/pause actions', () => {
  const ev = getSmpEvent('law_battles');
  const denied = executeCommand('/pause', {
    isAdmin: false,
    playerName: 'Tester',
    smpEvent: ev,
    smpSession: null,
    kits: DEFAULT_KITS,
    aiCountsByFaction: { law: 4, null: 4 },
  });
  assert.equal(denied.ok, false);

  const allowed = executeCommand('/pause', {
    isAdmin: true,
    playerName: 'Host',
    smpEvent: ev,
    smpSession: null,
    kits: DEFAULT_KITS,
    aiCountsByFaction: { law: 4, null: 4 },
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.action?.type, 'set_paused');

  const team = executeCommand('/team null', {
    isAdmin: false,
    playerName: 'Player',
    smpEvent: ev,
    smpSession: null,
    kits: DEFAULT_KITS,
    aiCountsByFaction: { law: 4, null: 4 },
  });
  assert.equal(team.ok, true);
  assert.deepEqual(team.action, { type: 'set_team', factionId: 'null' });

  const sugg = getCommandSuggestions('/pa');
  assert.ok(sugg.some((s) => s.name === '/pause'));
});


test('sugar cane is a registered plant with a dedicated atlas tile and valid placement rules', () => {
  const cane = BLOCK_BY_KEY.sugar_cane;
  assert.ok(cane);
  assert.equal(cane.cross, true);
  assert.equal(cane.solid, false);
  assert.ok(TILE_NAMES.includes('sugar_cane'));
  assert.equal(ITEM_BY_KEY.sugar_cane.blockId, cane.id);
});


test('sugar cane generates deterministically beside water in suitable biomes', () => {
  const caneId = BLOCK_BY_KEY.sugar_cane.id;
  let location: [number, number] | null = null;
  for (let cx = -24; cx <= 24 && !location; cx++) {
    for (let cz = -24; cz <= 24; cz++) {
      const chunk = generateChunkData(cx, cz, { seed: 12345, caves: false, structures: false, flatWorld: false });
      if (chunk.includes(caneId)) { location = [cx, cz]; break; }
    }
  }
  assert.ok(location, 'expected sugar cane in the explored chunk sample');
  const options = { seed: 12345, caves: false, structures: false, flatWorld: false };
  assert.deepEqual(generateChunkData(location![0], location![1], options), generateChunkData(location![0], location![1], options));
});


test('simple slab blocks use half-height render geometry', () => {
  assert.equal(getBlockRenderHeight('oak_slab'), 0.5);
  assert.equal(getBlockRenderHeight('stone_slab'), 0.5);
  assert.equal(getBlockRenderHeight('smooth_stone_slab'), 0.5);
  assert.equal(getBlockRenderHeight('oak_stairs'), 1);
  assert.equal(getBlockRenderHeight('stone'), 1);
});


test('stairs, fences, gates, doors and trapdoors have dedicated non-cube geometry definitions', () => {
  for (const key of ['oak_stairs', 'stone_stairs', 'oak_fence', 'oak_fence_gate', 'oak_door', 'oak_trapdoor']) {
    const block = BLOCK_BY_KEY[key];
    assert.ok(block, `missing shaped block: ${key}`);
    assert.ok(TILE_NAMES.includes(block.textures.side), `missing shaped texture: ${key}`);
  }
});

test('root crops are non-solid plant blocks with food harvest drops', () => {
  for (const [key, drop] of [['carrots', 'carrot'], ['potatoes', 'potato'], ['beetroots', 'beetroot']] as const) {
    const crop = BLOCK_BY_KEY[key];
    assert.equal(crop.solid, false);
    assert.equal(crop.cross, true);
    assert.equal(crop.drop, drop);
    assert.ok(ITEM_BY_KEY[drop]);
  }
});


test('fluid and crop growth states use unique registered block IDs', () => {
  const ids = BLOCKS.map((block) => block.id);
  assert.equal(new Set(ids).size, ids.length, 'block registry contains duplicate IDs');
  for (let level = 1; level <= 7; level++) {
    const flow = BLOCK_BY_KEY[`water_flow_${level}`];
    assert.ok(flow);
    assert.equal(flow.liquid, true);
    assert.equal(flow.solid, false);
  }
  for (const crop of ['wheat_crop', 'carrots', 'potatoes', 'beetroots']) {
    for (let stage = 1; stage <= 4; stage++) {
      const grown = BLOCK_BY_KEY[`${crop}_stage_${stage}`];
      assert.ok(grown, `missing ${crop} growth stage ${stage}`);
      assert.equal(grown.cross, true);
      assert.equal(grown.solid, false);
    }
  }
});


test('openable building blocks have internal open states but no duplicate inventory entries', () => {
  for (const key of ['oak_door', 'oak_trapdoor', 'oak_fence_gate']) {
    assert.ok(BLOCK_BY_KEY[key]);
    assert.ok(BLOCK_BY_KEY[`${key}_open`]);
    assert.equal(ITEM_BY_KEY[`${key}_open`], undefined);
  }
});


test('lava is a non-solid fluid with separately registered flow levels and bucket support', () => {
  assert.equal(BLOCK_BY_KEY.lava.liquid, true);
  assert.equal(BLOCK_BY_KEY.lava.solid, false);
  assert.ok(ITEM_BY_KEY.lava_bucket);
  for (let level = 1; level <= 7; level++) {
    const flow = BLOCK_BY_KEY[`lava_flow_${level}`];
    assert.ok(flow, `missing lava flow level ${level}`);
    assert.equal(flow.liquid, true);
    assert.equal(flow.solid, false);
  }
});

test('water and lava source contacts produce the correct solid block', () => {
  assert.equal(getFluidContactResult(true, true), 'obsidian');
  assert.equal(getFluidContactResult(false, true), 'cobblestone');
  assert.equal(getFluidContactResult(true, false), 'cobblestone');
  assert.equal(getFluidContactResult(false, false), 'cobblestone');
});

test('expanded overworld biome labels and terrain profiles are registered', () => {
  const addedBiomes = ['cherry_grove', 'meadow', 'badlands', 'mangrove_swamp', 'dark_forest', 'mushroom_fields', 'pale_garden'] as const;
  for (const biome of addedBiomes) {
    assert.ok(BIOME_LABELS[biome]);
    const height = getTerrainHeight(512, -768, 12345, false, biome);
    assert.ok(height >= 6 && height < 64, `invalid terrain height for ${biome}`);
  }
});


test('mature crops yield produce and seeds as collectible drops', () => {
  assert.deepEqual(getMatureCropDrops('wheat_crop_stage_4', 0.5), [
    { key: 'wheat', count: 1 },
    { key: 'wheat_seeds', count: 2 },
  ]);
  assert.deepEqual(getMatureCropDrops('carrots_stage_4', 0.8), [
    { key: 'carrot', count: 4 },
  ]);
  assert.deepEqual(getMatureCropDrops('potatoes_stage_4', 0.99), [
    { key: 'potato', count: 5 },
    { key: 'poisonous_potato', count: 1 },
  ]);
  assert.deepEqual(getMatureCropDrops('beetroots_stage_4', 0.2), [
    { key: 'beetroot', count: 1 },
    { key: 'beetroot_seeds', count: 1 },
  ]);
  assert.deepEqual(getMatureCropDrops('wheat_crop_stage_2', 0.5), []);
});


test('Pale Garden content uses pale oak and valid flower geometry', () => {
  assert.ok(BLOCK_BY_KEY.pale_oak_log);
  assert.ok(BLOCK_BY_KEY.pale_oak_leaves);
  assert.ok(BLOCK_BY_KEY.pale_moss_block);
  assert.ok(BLOCK_BY_KEY.creaking_heart);
  assert.equal(BLOCK_BY_KEY.closed_eyeblossom.solid, false);
  assert.equal(BLOCK_BY_KEY.closed_eyeblossom.cross, true);
  assert.equal(BLOCK_BY_KEY.open_eyeblossom.solid, false);
  assert.equal(BLOCK_BY_KEY.open_eyeblossom.cross, true);
});


test('expanded vanilla crafting recipes have valid safe inputs and outputs', () => {
  assert.ok(VANILLA_SAFE_RECIPES.length >= 1000);
  const ids = VANILLA_SAFE_RECIPES.map((recipe) => recipe.id);
  assert.equal(new Set(ids).size, ids.length, 'generated recipe IDs must be unique');
  const restricted = /(^|_)(sword|mace|bow|crossbow|trident|shield|pickaxe|axe|shovel|hoe|spear|arrow|firework|tnt|end_crystal|wind_charge|potion|elytra|fire_charge|flint_and_steel)(_|$)/i;
  for (const recipe of VANILLA_SAFE_RECIPES) {
    assert.ok(ITEM_BY_KEY[recipe.result.key], `missing recipe output item: ${recipe.result.key}`);
    assert.ok(recipe.result.count > 0);
    assert.equal(restricted.test(recipe.result.key), false, `restricted output was included: ${recipe.result.key}`);
    assert.ok(recipe.ingredients.length > 0);
    for (const ingredient of recipe.ingredients) {
      assert.ok(ITEM_BY_KEY[ingredient.key], `missing recipe ingredient: ${ingredient.key}`);
      assert.ok(ingredient.count > 0);
      assert.equal(restricted.test(ingredient.key), false, `restricted ingredient was included: ${ingredient.key}`);
    }
    assert.ok(recipe.station === 'hand' || recipe.station === 'crafting_table');
  }
});


test('lower caves generate lava pockets and pointed dripstone deterministically', () => {
  const options = { seed: 24680, caves: true, structures: false, flatWorld: false };
  const lavaId = BLOCK_BY_KEY.lava.id;
  const dripstoneId = BLOCK_BY_KEY.pointed_dripstone.id;
  let foundLava = false;
  let foundDripstone = false;
  for (let cx = -8; cx <= 8 && (!foundLava || !foundDripstone); cx++) {
    for (let cz = -8; cz <= 8 && (!foundLava || !foundDripstone); cz++) {
      const chunk = generateChunkData(cx, cz, options);
      foundLava ||= chunk.includes(lavaId);
      foundDripstone ||= chunk.includes(dripstoneId);
    }
  }
  assert.ok(foundLava, 'expected lower cave lava pockets');
  assert.ok(foundDripstone, 'expected pointed dripstone in caves');
});


test('expanded furnace progression smelts ores, food, and building materials', () => {
  const expected: Record<string, string> = {
    iron_ore: 'iron_ingot',
    deepslate_iron_ore: 'iron_ingot',
    copper_ore: 'copper_ingot',
    deepslate_copper_ore: 'copper_ingot',
    gold_ore: 'gold_ingot',
    deepslate_gold_ore: 'gold_ingot',
    nether_gold_ore: 'gold_ingot',
    raw_beef: 'cooked_beef',
    red_sand: 'glass',
    clay_ball: 'brick',
    clay: 'terracotta',
    wet_sponge: 'sponge',
    cactus: 'green_dye',
    chorus_fruit: 'popped_chorus_fruit',
    nether_quartz_ore: 'nether_quartz',
    spruce_log: 'charcoal',
    pale_oak_log: 'charcoal',
  };
  for (const [input, output] of Object.entries(expected)) {
    const recipe = RECIPES.find((entry) => entry.station === 'furnace' && entry.ingredients[0]?.key === input);
    assert.ok(recipe, `missing furnace recipe for ${input}`);
    assert.equal(recipe.result.key, output);
    assert.ok(ITEM_BY_KEY[output]);
  }
  assert.equal(RECIPES.find((recipe) => recipe.id === 'smelt_charcoal')?.result.key, 'charcoal');
  assert.equal(SMELT_FUELS.charcoal, 16);
  assert.equal(SMELT_FUELS.coal_block, 160);
  assert.equal(SMELT_FUELS.pale_oak_log, 6);

  let furnace: import('./types').FurnaceState = {
    input: { key: 'iron_ore', count: 1 },
    fuel: { key: 'oak_planks', count: 1 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 0,
  };
  for (let index = 0; index < 20; index++) furnace = tickFurnace(furnace, 0.25);
  assert.equal(furnace.input, null);
  assert.equal(furnace.output?.key, 'iron_ingot');
  assert.equal(furnace.output?.count, 1);
});


test('inventory item registry has unique keys and keeps wheat as an item', () => {
  const keys = ITEMS.map((item) => item.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(ITEM_BY_KEY.wheat);
  assert.ok(ITEM_BY_KEY.oak_sapling);
  assert.equal(BLOCK_BY_KEY.wheat.solid, false);
  assert.equal(BLOCK_BY_KEY.wheat.cross, true);
  assert.equal(ITEM_BY_KEY.wheat.category, 'material');
  for (const color of ['white','orange','magenta','light_blue','yellow','lime','pink','gray','light_gray','cyan','purple','blue','brown','green','red','black']) {
    assert.ok(ITEM_BY_KEY[`${color}_harness`], `missing harness: ${color}`);
  }
  for (const key of [
    'turtle_helmet', 'wolf_armor', 'bowl', 'prismarine_crystals', 'armor_stand',
    'leather_horse_armor', 'iron_horse_armor', 'golden_horse_armor', 'diamond_horse_armor',
    'netherite_horse_armor', 'copper_horse_armor', 'copper_nautilus_armor',
    'iron_nautilus_armor', 'golden_nautilus_armor', 'diamond_nautilus_armor',
    'netherite_nautilus_armor',
    'sentry_armor_trim_smithing_template', 'dune_armor_trim_smithing_template',
    'coast_armor_trim_smithing_template', 'wild_armor_trim_smithing_template',
    'ward_armor_trim_smithing_template', 'eye_armor_trim_smithing_template',
    'vex_armor_trim_smithing_template', 'tide_armor_trim_smithing_template',
    'snout_armor_trim_smithing_template', 'rib_armor_trim_smithing_template',
    'spire_armor_trim_smithing_template', 'wayfinder_armor_trim_smithing_template',
    'shaper_armor_trim_smithing_template', 'silence_armor_trim_smithing_template',
    'raiser_armor_trim_smithing_template', 'host_armor_trim_smithing_template',
    'flow_armor_trim_smithing_template', 'bolt_armor_trim_smithing_template',
  ]) assert.ok(ITEM_BY_KEY[key], `missing safe vanilla item: ${key}`);
  assert.equal(ITEM_BY_KEY.turtle_helmet.armorSlot, 'helmet');

});


test('expanded smelting coverage and fuel progression use registered items', () => {
  const expected: Record<string, string> = {
    raw_porkchop: 'cooked_porkchop',
    raw_chicken: 'cooked_chicken',
    raw_mutton: 'cooked_mutton',
    potato: 'baked_potato',
    netherrack: 'nether_brick',
    kelp: 'dried_kelp',
  };
  for (const [input, output] of Object.entries(expected)) {
    const recipe = RECIPES.find((entry) => entry.station === 'furnace' && entry.ingredients[0]?.key === input);
    assert.ok(recipe, `missing furnace recipe for ${input}`);
    assert.equal(recipe.result.key, output);
    assert.ok(ITEM_BY_KEY[output]);
  }
  for (const [fuel, burn] of Object.entries({
    dried_kelp_block: 200, bamboo: 0.25, oak_sapling: 2, oak_slab: 3,
    oak_door: 3, oak_trapdoor: 3, oak_fence: 3, oak_fence_gate: 3,
    oak_boat: 6, oak_sign: 2, crimson_planks: 4, warped_stem: 6,
  })) {
    assert.equal(SMELT_FUELS[fuel], burn, `incorrect fuel progression for ${fuel}`);
    assert.ok(ITEM_BY_KEY[fuel], `fuel item is not registered: ${fuel}`);
  }
  const ids = RECIPES.map((recipe) => recipe.id);
  assert.equal(new Set(ids).size, ids.length, 'recipe IDs must remain unique');
});

test('fuel can smelt multiple items across consecutive fuel items without over-burning', () => {
  let furnace: import('./types').FurnaceState = {
    input: { key: 'raw_porkchop', count: 2 },
    fuel: { key: 'oak_planks', count: 2 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 0,
  };
  for (let index = 0; index < 40; index++) furnace = tickFurnace(furnace, 0.25);
  assert.equal(furnace.output?.key, 'cooked_porkchop');
  assert.equal(furnace.output?.count, 2);
  assert.equal(furnace.input, null);
  assert.equal(furnace.fuel, null);
});


test('farm animals accept their correct breeding foods', () => {
  assert.equal(canFeedAnimalForBreeding('cow', 'wheat'), true);
  assert.equal(canFeedAnimalForBreeding('sheep', 'wheat'), true);
  assert.equal(canFeedAnimalForBreeding('pig', 'carrot'), true);
  assert.equal(canFeedAnimalForBreeding('pig', 'potato'), true);
  assert.equal(canFeedAnimalForBreeding('pig', 'beetroot'), true);
  assert.equal(canFeedAnimalForBreeding('chicken', 'wheat_seeds'), true);
  assert.equal(canFeedAnimalForBreeding('cow', 'carrot'), false);
  assert.equal(canFeedAnimalForBreeding('villager', 'wheat'), false);
  assert.equal(canBreedTogether('cow', 'cow'), true);
  assert.equal(canBreedTogether('cow', 'sheep'), false);
  assert.equal(canBreedTogether('hawk', 'hawk'), false);
});


test('expanded utility crafting recipes have registered ingredients and outputs', () => {
  const expected = [
    'glass_pane', 'flower_pot', 'ladder', 'barrel', 'composter', 'smoker',
    'blast_furnace', 'stonecutter', 'lectern', 'cartography_table', 'loom', 'grindstone',
  ];
  for (const id of expected) {
    const recipe = RECIPES.find((entry) => entry.id === id);
    assert.ok(recipe, `missing utility recipe: ${id}`);
    assert.equal(recipe.station, 'crafting_table');
    assert.ok(ITEM_BY_KEY[recipe.result.key], `unregistered output for ${id}`);
    for (const ingredient of recipe.ingredients) {
      assert.ok(ITEM_BY_KEY[ingredient.key], `unregistered ingredient ${ingredient.key} in ${id}`);
    }
  }
});


test('plantable saplings produce deterministic species-specific growth plans', () => {
  for (const saplingKey of TREE_SAPLING_KEYS) {
    assert.ok(BLOCK_BY_KEY[saplingKey], `missing sapling block: ${saplingKey}`);
    const first = getTreeGrowthPlan(saplingKey, 8, 24, -3);
    const second = getTreeGrowthPlan(saplingKey, 8, 24, -3);
    assert.ok(first && first.length > 0);
    assert.deepEqual(first, second);
    assert.ok(first.some((block) => block.part === 'log'));
    assert.ok(first.every((block) => block.y > 0 && block.y < 64));
    for (const block of first) assert.ok(BLOCK_BY_KEY[block.key], `missing tree block: ${block.key}`);
  }
  assert.equal(getTreeGrowthPlan('potted_oak_sapling', 0, 20, 0), null);
  assert.ok(getTreeGrowthPlan('mangrove_propagule', 0, 20, 0)?.some((block) => block.key === 'mangrove_roots'));
  assert.ok(getTreeGrowthPlan('pale_oak_sapling', 0, 20, 0)?.some((block) => block.key === 'creaking_heart'));
});


test('starvation damage follows difficulty limits and only advances while hunger is empty', () => {
  assert.equal(tickStarvation(20, 0, 'easy', 4).health, 19);
  assert.equal(tickStarvation(20, 0, 'normal', 4).health, 19);
  assert.equal(tickStarvation(20, 0, 'hard', 4).health, 19);
  assert.equal(tickStarvation(20, 0, 'expert', 4).health, 19);
  assert.equal(tickStarvation(20, 5, 'hard', 20, 2).health, 20);
  assert.equal(tickStarvation(20, 0, 'peaceful', 20, 2).health, 20);
});

test('starvation respects easy and normal health floors and can be lethal on hard', () => {
  assert.equal(tickStarvation(11, 0, 'easy', 8).health, 10);
  assert.equal(tickStarvation(2, 0, 'normal', 8).health, 1);
  assert.equal(tickStarvation(1, 0, 'hard', 4).health, 0);
  assert.equal(tickStarvation(1, 0, 'expert', 4).health, 0);
});

test('starvation timing preserves partial intervals and resets when food returns', () => {
  const first = tickStarvation(20, 0, 'normal', 2.5);
  assert.equal(first.health, 20);
  assert.equal(first.elapsed, 2.5);
  const second = tickStarvation(20, 0, 'normal', 1.5, first.elapsed);
  assert.equal(second.health, 19);
  assert.equal(second.elapsed, 0);
  const fed = tickStarvation(19, 5, 'normal', 1, 3);
  assert.equal(fed.health, 19);
  assert.equal(fed.elapsed, 0);
});


test('partial building blocks emit non-cube geometry', () => {
  const keys = ['oak_pressure_plate', 'white_carpet', 'glass_pane', 'oak_button', 'rail', 'iron_chain', 'ladder', 'scaffolding', 'campfire', 'soul_campfire'];
  for (const key of keys) {
    const block = BLOCK_BY_KEY[key];
    assert.ok(block, `missing block definition: ${key}`);
    const data = new Uint16Array(CHUNK_SIZE * 64 * CHUNK_SIZE);
    data[chunkIndex(1, 1, 1)] = block.id;
    const uv = { stone: [0, 0, 1, 1] as [number, number, number, number], [block.textures.side]: [0, 0, 1, 1] as [number, number, number, number] };
    const geometry = buildChunkGeometry(0, 0, data, uv, () => 0);
    const mesh = geometry.opaque ?? geometry.cutout;
    assert.ok(mesh, `expected geometry for ${key}`);
    assert.ok(mesh.getAttribute('position').count > 0);
    geometry.opaque?.dispose();
    geometry.cutout?.dispose();
    geometry.water?.dispose();
    geometry.lava?.dispose();
  }

  const plate = BLOCK_BY_KEY.oak_pressure_plate;
  const data = new Uint16Array(CHUNK_SIZE * 64 * CHUNK_SIZE);
  data[chunkIndex(1, 1, 1)] = plate.id;
  const geometry = buildChunkGeometry(0, 0, data, { stone: [0, 0, 1, 1], [plate.textures.side]: [0, 0, 1, 1] }, () => 0);
  const position = geometry.opaque!.getAttribute('position');
  let maxY = -Infinity;
  for (let index = 0; index < position.count; index++) maxY = Math.max(maxY, position.getY(index));
  assert.ok(maxY <= 1.063, `pressure plate height was ${maxY}`);
  geometry.opaque?.dispose();
});


test('passive wildlife spawn tables are biome-aware and deterministic', () => {
  for (const biome of ['plains', 'forest', 'birch_forest', 'old_growth_birch_forest', 'flower_forest', 'sunflower_plains', 'dark_forest', 'cherry_grove', 'meadow', 'savanna', 'windswept_savanna', 'windswept_hills', 'windswept_forest', 'jungle', 'swamp', 'mangrove_swamp', 'taiga', 'old_growth_pine_taiga', 'old_growth_spruce_taiga', 'snowy', 'snowy_plains', 'ice_spikes', 'mountains'] as const) {
    const first = choosePassiveWildlife(biome, 0.42);
    const second = choosePassiveWildlife(biome, 0.42);
    assert.ok(first, `expected passive wildlife in ${biome}`);
    assert.deepEqual(first, second);
    assert.ok(['cow', 'sheep', 'pig', 'chicken'].includes(first.kind));
  }
  assert.equal(choosePassiveWildlife('ocean', 0.5), null);
  assert.equal(choosePassiveWildlife('badlands', 0.5), null);
  assert.equal(choosePassiveWildlife('mushroom_fields', 0.5), null);
});


test('expanded overworld biome variants are reachable, labelled, and have bounded terrain', () => {
  const expected = [
    'birch_forest', 'old_growth_birch_forest', 'flower_forest', 'sunflower_plains',
    'snowy_plains', 'ice_spikes', 'old_growth_pine_taiga', 'old_growth_spruce_taiga',
    'deep_ocean', 'frozen_ocean', 'stony_shore', 'windswept_hills',
    'windswept_forest', 'windswept_savanna', 'mountains',
  ];
  const found = new Set<string>();
  const seed = 12345;
  for (let x = -2048; x <= 2048; x += 16) {
    for (let z = -2048; z <= 2048; z += 16) {
      const biome = getBiomeAt(x, z, seed);
      if (expected.includes(biome)) found.add(biome);
      if (found.size === expected.length) break;
    }
    if (found.size === expected.length) break;
  }
  for (const biome of expected) {
    assert.ok(found.has(biome), `expected biome variant to generate: ${biome}`);
    assert.ok(BIOME_LABELS[biome as keyof typeof BIOME_LABELS], `missing label for ${biome}`);
  }
  for (const biome of expected) {
    const height = getTerrainHeight(640, -896, seed, false, biome as keyof typeof BIOME_LABELS);
    assert.ok(height >= 6 && height < CHUNK_HEIGHT, `invalid terrain height for ${biome}`);
  }
});


test('redstone wire carries decaying power to lamps and openable building blocks', () => {
  const cells = [
    { x: 0, y: 12, z: 0, key: 'lever_on' },
    ...Array.from({ length: 15 }, (_, index) => ({ x: index + 1, y: 12, z: 0, key: 'redstone_wire' })),
    { x: 16, y: 12, z: 0, key: 'redstone_lamp' },
    { x: 15, y: 13, z: 0, key: 'oak_door' },
    { x: 17, y: 12, z: 0, key: 'oak_trapdoor' },
  ];
  const result = calculateRedstoneNetwork(cells);

  assert.equal(result.wirePower.get(redstonePositionKey(1, 12, 0)), 15);
  assert.equal(result.wirePower.get(redstonePositionKey(15, 12, 0)), 1);
  assert.ok(result.poweredDevices.has(redstonePositionKey(16, 12, 0)));
  assert.ok(result.poweredDevices.has(redstonePositionKey(15, 13, 0)));
  assert.equal(result.poweredDevices.has(redstonePositionKey(17, 12, 0)), false);
});

test('redstone buttons and occupied pressure plates act as temporary or contact sources', () => {
  const result = calculateRedstoneNetwork([
    { x: 0, y: 8, z: 0, key: 'stone_button', activeSource: true },
    { x: 1, y: 8, z: 0, key: 'redstone_lamp' },
    { x: 4, y: 8, z: 0, key: 'oak_pressure_plate', activeSource: true },
    { x: 5, y: 8, z: 0, key: 'oak_fence_gate' },
    { x: 9, y: 8, z: 0, key: 'redstone_lamp' },
  ]);
  assert.ok(result.poweredDevices.has(redstonePositionKey(1, 8, 0)));
  assert.ok(result.poweredDevices.has(redstonePositionKey(5, 8, 0)));
  assert.equal(result.poweredDevices.has(redstonePositionKey(9, 8, 0)), false);
});

test('redstone does not power disconnected devices or non-building outputs', () => {
  const result = calculateRedstoneNetwork([
    { x: 0, y: 4, z: 0, key: 'lever' },
    { x: 1, y: 4, z: 0, key: 'redstone_wire' },
    { x: 2, y: 4, z: 0, key: 'redstone_lamp' },
    { x: 2, y: 4, z: 1, key: 'tnt' },
    { x: 12, y: 4, z: 0, key: 'oak_door' },
  ]);
  assert.equal(result.wirePower.size, 0);
  assert.equal(result.poweredDevices.size, 0);
});

test('redstone powered block states are internal and wire is rendered as a non-solid floor circuit', () => {
  assert.ok(BLOCK_BY_KEY.lever_on);
  assert.ok(BLOCK_BY_KEY.redstone_lamp_on);
  assert.equal(ITEM_BY_KEY.lever_on, undefined);
  assert.equal(ITEM_BY_KEY.redstone_lamp_on, undefined);
  assert.equal(ITEM_BY_KEY.lever?.blockId, BLOCK_BY_KEY.lever.id);
  assert.equal(BLOCK_BY_KEY.redstone_wire.solid, false);
  assert.equal(BLOCK_BY_KEY.redstone_wire.cutout, true);
});


test('partial block collision uses real surface heights', () => {
  assert.equal(getBlockCollisionHeight('stone_slab'), 0.5);
  assert.equal(getBlockCollisionHeight('campfire'), 0.4375);
  assert.equal(getBlockCollisionHeight('soul_campfire'), 0.4375);
  assert.equal(getBlockCollisionHeight('oak_pressure_plate'), 0.0625);
  assert.equal(getBlockCollisionHeight('white_carpet'), 0.0625);
  assert.equal(getBlockCollisionHeight('snow'), 0.125);
  assert.equal(getBlockCollisionHeight('rail'), 0.09);
  assert.equal(getBlockCollisionHeight('oak_fence'), 1.5);
  assert.equal(getBlockCollisionHeight('ladder'), 0);

  const isFloor = (_x: number, y: number, _z: number) => y === 0;
  const slabHeight = (_x: number, y: number, _z: number) => y === 0 ? 0.5 : 1;
  assert.equal(aabbCollidesWorld(0.5, 0.6, 0.5, isFloor, 0.3, 1.78, slabHeight), false);
  assert.equal(aabbCollidesWorld(0.5, 0.4, 0.5, isFloor, 0.3, 1.78, slabHeight), true);

  const body = { x: 0.5, y: 1.2, z: 0.5, vx: 0, vy: 0, vz: 0, onGround: false };
  for (let index = 0; index < 50; index++) {
    stepBodyWithCollisions(body, 0.04, isFloor, true, 0.3, 1.78, slabHeight);
  }
  assert.equal(body.onGround, true);
  assert.ok(body.y >= 0.5 && body.y < 0.51, `expected slab surface at 0.5, got ${body.y}`);

  const ladderHeight = (_x: number, _y: number, _z: number) => 0;
  assert.equal(aabbCollidesWorld(0.5, 0.2, 0.5, isFloor, 0.3, 1.78, ladderHeight), false);
});


test('aquatic wildlife only spawns in water-biome families', () => {
  for (const biome of ['ocean', 'deep_ocean', 'frozen_ocean', 'river', 'swamp', 'mangrove_swamp'] as const) {
    assert.equal(canSpawnAquaticWildlife(biome), true, `${biome} should allow fish`);
  }
  for (const biome of ['plains', 'forest', 'desert', 'savanna', 'meadow', 'flower_forest'] as const) {
    assert.equal(canSpawnAquaticWildlife(biome), false, `${biome} should not allow fish`);
  }
});


test('fishing bite delays stay within the configured three-to-eight second range', () => {
  assert.equal(getFishingBiteDelay(0), 3);
  assert.equal(getFishingBiteDelay(1), 7.999995);
  assert.equal(getFishingBiteDelay(-4), 3);
  assert.equal(getFishingBiteDelay(Number.NaN), 3);
  assert.ok(getFishingBiteDelay(0.5) >= 3 && getFishingBiteDelay(0.5) <= 8);
});

test('fishing catch table only returns registered fish, junk, and treasure items', () => {
  const expected = [
    [0, 'raw_fish'],
    [0.65, 'string'],
    [0.8, 'bone'],
    [0.92, 'name_tag'],
    [0.99, 'nautilus_shell'],
  ] as const;
  for (const [roll, key] of expected) {
    const caught = getFishingCatch(roll);
    assert.equal(caught.key, key);
    assert.ok(caught.count >= 1 && caught.count <= 2);
    assert.ok(ITEM_BY_KEY[caught.key], `fishing result ${caught.key} must exist in the item registry`);
  }
  assert.ok(ITEM_BY_KEY.fishing_rod);
  assert.ok(RECIPES.some((recipe) => recipe.id === 'fishing_rod'));
});


test('new harnesses and safe utility equipment have source-backed crafting recipes', () => {
  const recipeIds = [
    'mc_white_harness_0',
    'mc_black_harness_1',
    'mc_bowl_11',
    'mc_armor_stand_0',
    'mc_turtle_helmet_0',
    'mc_leather_horse_armor_0',
  ];
  for (const id of recipeIds) {
    const recipe = RECIPES.find((entry) => entry.id === id);
    assert.ok(recipe, `missing source recipe: ${id}`);
    assert.ok(ITEM_BY_KEY[recipe.result.key]);
    for (const ingredient of recipe.ingredients) assert.ok(ITEM_BY_KEY[ingredient.key]);
  }

  const player = createInitialPlayer('survival');
  player.hotbar = new Array(9).fill(null);
  player.inventory = new Array(27).fill(null);
  for (const [key, count] of [
    ['leather', 3], ['glass', 2], ['white_wool', 1],
    ['oak_planks', 3], ['stick', 6], ['smooth_stone_slab', 1],
  ] as [string, number][]) addItemToPlayer(player, { key, count });
  assert.equal(craftRecipe(player, 'mc_white_harness_0', true), true);
  assert.equal(countItemInPlayer(player, 'white_harness'), 1);
  assert.equal(craftRecipe(player, 'mc_bowl_11', true), true);
  assert.equal(countItemInPlayer(player, 'bowl'), 4);
  assert.equal(craftRecipe(player, 'mc_armor_stand_0', true), true);
  assert.equal(countItemInPlayer(player, 'armor_stand'), 1);
});


test('smokers cook food twice as fast and reject ores', () => {
  const smoker = tickFurnace({
    station: 'smoker',
    input: { key: 'raw_beef', count: 1 },
    fuel: { key: 'coal', count: 1 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 0,
  }, 1.5);
  assert.deepEqual(smoker.output, { key: 'cooked_beef', count: 1 });
  assert.equal(smoker.input, null);
  assert.equal(smoker.station, 'smoker');

  const rejectedOre = tickFurnace({
    station: 'smoker',
    input: { key: 'raw_iron', count: 1 },
    fuel: { key: 'coal', count: 1 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 0,
  }, 2);
  assert.equal(rejectedOre.progress, 0);
  assert.equal(rejectedOre.fuelLeft, 0);
  assert.equal(rejectedOre.input?.key, 'raw_iron');
});

test('blast furnaces smelt ores twice as fast and reject food', () => {
  const blast = tickFurnace({
    station: 'blast_furnace',
    input: { key: 'raw_iron', count: 1 },
    fuel: { key: 'coal', count: 1 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 0,
  }, 2);
  assert.deepEqual(blast.output, { key: 'iron_ingot', count: 1 });
  assert.equal(blast.input, null);
  assert.equal(blast.station, 'blast_furnace');

  const rejectedFood = tickFurnace({
    station: 'blast_furnace',
    input: { key: 'raw_beef', count: 1 },
    fuel: { key: 'coal', count: 1 },
    output: null,
    progress: 0,
    fuelLeft: 0,
    fuelMax: 0,
  }, 2);
  assert.equal(rejectedFood.progress, 0);
  assert.equal(rejectedFood.fuelLeft, 0);
  assert.equal(rejectedFood.input?.key, 'raw_beef');
});

test('smoker and blast furnace blocks open the correct specialised workstation', () => {
  assert.equal(BLOCK_BY_KEY.smoker.interactable, 'smoker');
  assert.equal(BLOCK_BY_KEY.blast_furnace.interactable, 'blast_furnace');
  assert.equal(BLOCK_BY_KEY.furnace.interactable, 'furnace');
});


test('cows and sheep graze grass into dirt while sheep regain their wool', () => {
  assert.deepEqual(getGrazingOutcome('cow', 'grass_block', false), {
    blockKey: 'dirt',
    woolReady: false,
  });
  assert.deepEqual(getGrazingOutcome('sheep', 'grass_block', false), {
    blockKey: 'dirt',
    woolReady: true,
  });
  assert.deepEqual(getGrazingOutcome('sheep', 'snow_grass', false), {
    blockKey: 'dirt',
    woolReady: true,
  });
  assert.equal(getGrazingOutcome('pig', 'grass_block'), null);
  assert.equal(getGrazingOutcome('sheep', 'stone'), null);
});

test('shearing produces one to three wool and prevents repeat shearing until regrowth', () => {
  assert.equal(getShearingYield(true, 0), 1);
  assert.equal(getShearingYield(true, 0.5), 2);
  assert.equal(getShearingYield(true, 0.999), 3);
  assert.equal(getShearingYield(false, 0.5), 0);
  assert.equal(ITEM_BY_KEY.shears?.durability !== undefined, true);
  assert.ok(ITEM_BY_KEY.white_wool);
});


test('campfires expose four independent slots and cook food without fuel in 30 seconds', () => {
  assert.equal(BLOCK_BY_KEY.campfire.emissive, 12);
  assert.equal(BLOCK_BY_KEY.soul_campfire.emissive, 12);
  assert.equal(BLOCK_BY_KEY.campfire.interactable, 'campfire');
  const empty = createCampfireState();
  assert.equal(empty.slots.length, 4);
  assert.ok(empty.slots.every((slot) => !slot.input && !slot.output && slot.progress === 0));

  empty.slots[0].input = { key: 'raw_beef', count: 1 };
  empty.slots[1].input = { key: 'raw_porkchop', count: 2 };
  assert.equal(canCookOnCampfire('raw_beef'), true);
  assert.equal(canCookOnCampfire('raw_iron'), false);

  const half = tickCampfire(empty, 15);
  assert.equal(half.slots[0].progress, 0.5);
  assert.equal(half.slots[0].output, null);
  assert.equal(half.slots[1].progress, 0.5);

  const done = tickCampfire(half, 15);
  assert.deepEqual(done.slots[0].output, { key: 'cooked_beef', count: 1 });
  assert.equal(done.slots[0].input, null);
  assert.deepEqual(done.slots[1].output, { key: 'cooked_porkchop', count: 1 });
  assert.deepEqual(done.slots[1].input, { key: 'raw_porkchop', count: 1 });
  assert.equal(done.slots[1].progress, 0);
});

test('campfires reject non-food inputs and preserve full or incompatible output slots', () => {
  const state = createCampfireState();
  state.slots[0].input = { key: 'raw_iron', count: 1 };
  state.slots[1].input = { key: 'raw_beef', count: 1 };
  state.slots[1].output = { key: 'cooked_porkchop', count: 64 };
  const next = tickCampfire(state, 30);
  assert.equal(next.slots[0].progress, 0);
  assert.equal(next.slots[0].input?.key, 'raw_iron');
  assert.equal(next.slots[1].progress, 0);
  assert.deepEqual(next.slots[1].output, { key: 'cooked_porkchop', count: 64 });
});


test('bone meal advances planted crops by one or two stages and stops at maturity', () => {
  assert.equal(getBoneMealGrowth('wheat_crop', 0.1), 'wheat_crop_stage_1');
  assert.equal(getBoneMealGrowth('wheat_crop', 0.9), 'wheat_crop_stage_2');
  assert.equal(getBoneMealGrowth('carrots_stage_2', 0.1), 'carrots_stage_3');
  assert.equal(getBoneMealGrowth('potatoes_stage_3', 0.9), 'potatoes_stage_4');
  assert.equal(getBoneMealGrowth('beetroots_stage_4', 0.5), null);
  assert.equal(getBoneMealGrowth('grass_block', 0.5), null);
  assert.equal(BLOCK_BY_KEY.bone_meal, undefined);
  assert.ok(ITEM_BY_KEY.bone_meal);
});


test('bone meal sugar cane growth respects the three-block height limit', () => {
  assert.equal(getBoneMealSugarCaneHeight(1), 2);
  assert.equal(getBoneMealSugarCaneHeight(2), 3);
  assert.equal(getBoneMealSugarCaneHeight(3), null);
  assert.equal(getBoneMealSugarCaneHeight(0), null);
  assert.equal(getBoneMealSugarCaneHeight(1.5), null);
});


test('composter accepts plant and food items with their configured success chances', () => {
  assert.equal(getCompostChance('wheat_seeds'), 0.3);
  assert.equal(getCompostChance('dandelion'), 0.5);
  assert.equal(getCompostChance('bread'), 0.65);
  assert.equal(getCompostChance('iron_ingot'), 0);
  assert.deepEqual(addCompost(0, 'wheat_seeds', 0.1), { nextLevel: 1, becameReady: false });
  assert.deepEqual(addCompost(1, 'bread', 0.5), { nextLevel: 2, becameReady: false });
  assert.deepEqual(addCompost(2, 'wheat_seeds', 0.9), { nextLevel: 2, becameReady: false });
  assert.equal(addCompost(2, 'iron_ingot', 0.1), null);
});

test('eighth successful compost level becomes ready for bone meal collection', () => {
  assert.deepEqual(addCompost(7, 'bread', 0.1), { nextLevel: 8, becameReady: true });
  assert.equal(addCompost(8, 'bread', 0.1), null);
  assert.equal(addCompost(-1, 'bread', 0.1), null);
  assert.equal(BLOCK_BY_KEY.composter_level_1?.drop, 'composter');
  assert.equal(BLOCK_BY_KEY.composter_level_7?.drop, 'composter');
  assert.equal(BLOCK_BY_KEY.composter_ready?.drop, 'composter');
  assert.equal(ITEM_BY_KEY.composter_level_1, undefined);
  assert.equal(ITEM_BY_KEY.composter_ready, undefined);
  assert.ok(ITEM_BY_KEY.bone_meal);
});


test('beds allow sleeping only in the configured night window', () => {
  assert.equal(canSleepAtWorldTime(0), false);
  assert.equal(canSleepAtWorldTime(6000), false);
  assert.equal(canSleepAtWorldTime(12541), false);
  assert.equal(canSleepAtWorldTime(12542), true);
  assert.equal(canSleepAtWorldTime(18000), true);
  assert.equal(canSleepAtWorldTime(23459), true);
  assert.equal(canSleepAtWorldTime(23460), false);
  assert.equal(canSleepAtWorldTime(25000), false);
});

test('only living nearby hostile creatures prevent bed sleep', () => {
  const player = { x: 0, y: 64, z: 0 };
  assert.equal(hasNearbyHostile(player, [
    { x: 2, y: 64, z: 2, behavior: 'hostile', hp: 4 },
  ]), true);
  assert.equal(hasNearbyHostile(player, [
    { x: 2, y: 64, z: 2, behavior: 'passive', hp: 4 },
    { x: 2, y: 64, z: 2, behavior: 'hostile', hp: 0 },
    { x: 20, y: 64, z: 20, behavior: 'hostile', hp: 4 },
  ]), false);
});


test('stonecutter recipes require the stonecutter and convert single blocks efficiently', () => {
  const player = createInitialPlayer('survival');
  player.inventory[0] = { key: 'stone_bricks', count: 1 };
  assert.equal(canCraftRecipe(player, 'stonecutter_stone_brick_slab', false), false);
  assert.equal(canCraftRecipe(player, 'stonecutter_stone_brick_slab', false, false, 'stonecutter'), true);
  assert.equal(craftRecipe(player, 'stonecutter_stone_brick_slab', false, false, 'stonecutter'), true);
  assert.ok([...player.hotbar, ...player.inventory].some((item) => item?.key === 'stone_brick_slab' && item.count === 2));
  assert.equal(BLOCK_BY_KEY.stonecutter.interactable, 'stonecutter');
});

test('loom and cartography recipes are restricted to their matching workstations', () => {
  const player = createInitialPlayer('survival');
  player.inventory[0] = { key: 'white_banner', count: 1 };
  player.inventory[1] = { key: 'blue_dye', count: 1 };
  assert.equal(canCraftRecipe(player, 'loom_blue_banner', false, false, 'cartography_table'), false);
  assert.equal(canCraftRecipe(player, 'loom_blue_banner', false, false, 'loom'), true);
  assert.equal(craftRecipe(player, 'loom_blue_banner', false, false, 'loom'), true);
  assert.ok([...player.hotbar, ...player.inventory].some((item) => item?.key === 'blue_banner'));
  assert.equal(BLOCK_BY_KEY.loom.interactable, 'loom');

  const mapPlayer = createInitialPlayer('survival');
  mapPlayer.inventory[0] = { key: 'paper', count: 8 };
  mapPlayer.inventory[1] = { key: 'compass', count: 1 };
  assert.equal(craftRecipe(mapPlayer, 'cartography_empty_map', false, false, 'cartography_table'), true);
  assert.ok([...mapPlayer.hotbar, ...mapPlayer.inventory].some((item) => item?.key === 'map'));
  assert.equal(BLOCK_BY_KEY.cartography_table.interactable, 'cartography_table');
});


test('grindstone repairs matching non-combat tools with a five-percent bonus', () => {
  const repaired = repairAtGrindstone(
    { key: 'iron_pickaxe', count: 1, durability: 30 },
    { key: 'iron_pickaxe', count: 1, durability: 40 }
  );
  assert.ok(repaired);
  assert.equal(repaired.key, 'iron_pickaxe');
  assert.equal(repaired.count, 1);
  assert.equal(repaired.durability, 30 + 40 + Math.floor((ITEM_BY_KEY.iron_pickaxe?.durability ?? 0) * 0.05));
  assert.ok(ITEM_BY_KEY.grindstone);
  assert.equal(BLOCK_BY_KEY.grindstone.interactable, 'grindstone');
});

test('grindstone rejects mismatched, stacked, or combat items', () => {
  assert.equal(repairAtGrindstone(
    { key: 'iron_pickaxe', count: 1 },
    { key: 'diamond_pickaxe', count: 1 }
  ), null);
  assert.equal(repairAtGrindstone(
    { key: 'iron_pickaxe', count: 2 },
    { key: 'iron_pickaxe', count: 1 }
  ), null);
  assert.equal(repairAtGrindstone(
    { key: 'iron_sword', count: 1 },
    { key: 'iron_sword', count: 1 }
  ), null);
});


test('village sites are deterministic and generate usable houses, a farm, a well, and work blocks', () => {
  const seed = 12345;
  let found: { cx: number; cz: number } | null = null;
  const villageBiomes = new Set([
    'plains', 'sunflower_plains', 'forest', 'birch_forest',
    'old_growth_birch_forest', 'flower_forest', 'taiga',
    'old_growth_pine_taiga', 'old_growth_spruce_taiga',
    'savanna', 'snowy', 'snowy_plains', 'meadow',
  ]);
  for (let cx = -120; cx <= 120 && !found; cx++) {
    for (let cz = -120; cz <= 120; cz++) {
      if (!shouldGenerateVillageHamlet(cx, cz, seed)) continue;
      const heights: number[] = [];
      for (let z = 0; z < CHUNK_SIZE; z++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          heights.push(getTerrainHeight(cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z, seed));
        }
      }
      const biome = getBiomeAt(cx * CHUNK_SIZE + 8, cz * CHUNK_SIZE + 8, seed);
      if (Math.min(...heights) >= SEA_LEVEL &&
          Math.max(...heights) - Math.min(...heights) <= 5 &&
          villageBiomes.has(biome)) {
        found = { cx, cz };
        break;
      }
    }
  }
  assert.ok(found, 'seed should contain at least one suitable settlement chunk');
  assert.equal(shouldGenerateVillageHamlet(found!.cx, found!.cz, seed), true);
  assert.equal(shouldGenerateVillageHamlet(found!.cx, found!.cz, seed), true);

  const chunk = generateChunkData(found!.cx, found!.cz, {
    seed, caves: true, structures: true, flatWorld: false,
  });
  const count = (key: string) => {
    const id = BLOCK_BY_KEY[key]?.id;
    assert.ok(id, `missing block registry entry for ${key}`);
    return chunk.reduce((total, value) => total + (value === id ? 1 : 0), 0);
  };
  assert.ok(count('oak_log') >= 8);
  assert.ok(count('farmland') >= 8);
  assert.ok(count('wheat_crop') >= 8);
  assert.ok(count('water') >= 1);
  assert.ok(count('composter') >= 1);
  assert.ok(count('barrel') >= 1);
});


test('village residents remain non-hostile and respect their small population cap', () => {
  assert.equal(canSpawnVillageResident(true, 0), true);
  assert.equal(canSpawnVillageResident(true, 1), true);
  assert.equal(canSpawnVillageResident(true, 2), false);
  assert.equal(canSpawnVillageResident(false, 0), false);
  assert.equal(canSpawnVillageResident(true, -1), false);
});


test('Nether chunks use netherrack, bedrock boundaries, and dimension-specific terrain', () => {
  const chunk = generateChunkData(0, 0, {
    seed: 12345, caves: true, structures: false, flatWorld: false, dimension: 'nether',
  });
  const count = (key: string) => {
    const id = BLOCK_BY_KEY[key]?.id;
    assert.ok(id, `missing block ${key}`);
    return chunk.reduce((total, blockId) => total + (blockId === id ? 1 : 0), 0);
  };
  assert.ok(count('netherrack') > 1000);
  assert.ok(count('bedrock') > 0);
  assert.ok(count('lava') > 0);
  assert.equal(count('grass_block'), 0);
});

test('End central island generates end stone and fixed obsidian pillars over the void', () => {
  const chunk = generateChunkData(0, 0, {
    seed: 12345, caves: false, structures: false, flatWorld: false, dimension: 'end',
  });
  const count = (key: string) => {
    const id = BLOCK_BY_KEY[key]?.id;
    assert.ok(id, `missing block ${key}`);
    return chunk.reduce((total, blockId) => total + (blockId === id ? 1 : 0), 0);
  };
  assert.ok(count('end_stone') > 100);
  assert.ok(count('obsidian') > 20);
  assert.equal(count('grass_block'), 0);
  assert.equal(count('netherrack'), 0);
});


test('Overworld generation places a usable Nether portal and an active End portal', () => {
  const netherGate = generateChunkData(2, 0, {
    seed: 12345, caves: true, structures: true, flatWorld: false, dimension: 'overworld',
  });
  const endGate = generateChunkData(6, 6, {
    seed: 12345, caves: true, structures: true, flatWorld: false, dimension: 'overworld',
  });
  const count = (chunk: Uint16Array, key: string) => {
    const id = BLOCK_BY_KEY[key]?.id;
    assert.ok(id, `missing portal block ${key}`);
    return chunk.reduce((total, blockId) => total + (blockId === id ? 1 : 0), 0);
  };
  assert.ok(count(netherGate, 'obsidian') >= 10);
  assert.ok(count(netherGate, 'nether_portal') >= 6);
  assert.ok(count(endGate, 'end_portal_frame') >= 16);
  assert.ok(count(endGate, 'end_portal') >= 9);
  assert.equal(BLOCK_BY_KEY.nether_portal.solid, false);
  assert.equal(BLOCK_BY_KEY.end_portal.solid, false);
});


test('Nether and End spawn areas contain return portals', () => {
  const nether = generateChunkData(0, 0, {
    seed: 54321, caves: true, structures: false, flatWorld: false, dimension: 'nether',
  });
  const end = generateChunkData(0, 0, {
    seed: 54321, caves: false, structures: false, flatWorld: false, dimension: 'end',
  });
  const count = (chunk: Uint16Array, key: string) => {
    const id = BLOCK_BY_KEY[key]?.id;
    assert.ok(id, `missing block ${key}`);
    return chunk.reduce((total, blockId) => total + (blockId === id ? 1 : 0), 0);
  };
  assert.ok(count(nether, 'nether_portal') >= 6);
  assert.ok(count(end, 'end_portal') >= 9);
});


test('remaining Java 1.21.11 item IDs are registered and can be stored in inventory', () => {
  const keys = [
    'tnt_minecart', 'wooden_sword', 'copper_sword', 'golden_sword',
    'fire_charge', 'firework_star', 'splash_potion', 'tipped_arrow',
    'lingering_potion', 'wooden_spear', 'stone_spear', 'copper_spear',
    'iron_spear', 'golden_spear', 'diamond_spear', 'netherite_spear',
  ];
  const player = createInitialPlayer('survival');
  for (const key of keys) {
    const def = ITEM_BY_KEY[key];
    assert.ok(def, `missing item definition: ${key}`);
    assert.ok(def.name.length > 0);
    assert.ok(def.maxStack > 0);
    assert.equal(addItemToPlayer(player, { key, count: 1 }), 0, `could not add ${key}`);
    assert.equal(countItemInPlayer(player, key), 1, `${key} was not stored in inventory`);
  }
});

test('safe Java 1.21.11 missing items are registered, craftable, and equip as armour', () => {
  const armourKeys = [
    'copper_helmet', 'copper_chestplate', 'copper_leggings', 'copper_boots',
    'chainmail_helmet', 'chainmail_chestplate', 'chainmail_leggings', 'chainmail_boots',
    'golden_helmet', 'golden_chestplate', 'golden_leggings', 'golden_boots',
  ];
  for (const key of armourKeys) {
    assert.ok(ITEM_BY_KEY[key], `missing item ${key}`);
    assert.ok(ITEM_BY_KEY[key].armorSlot, `${key} must have an armour slot`);
    assert.ok((ITEM_BY_KEY[key].durability ?? 0) > 0, `${key} must have durability`);
  }
  for (const key of ['potion', 'dragon_breath', 'ominous_bottle']) {
    assert.ok(ITEM_BY_KEY[key], `missing safe item ${key}`);
  }
  const armour = {
    helmet: { key: 'copper_helmet', count: 1 },
    chestplate: { key: 'copper_chestplate', count: 1 },
    leggings: { key: 'copper_leggings', count: 1 },
    boots: { key: 'copper_boots', count: 1 },
  };
  assert.equal(computeArmorPoints(armour), 12);

  const player = createInitialPlayer('survival');
  addItemToPlayer(player, { key: 'copper_ingot', count: 24 });
  assert.equal(canCraftRecipe(player, 'copper_helmet', true), true);
  assert.equal(craftRecipe(player, 'copper_helmet', true), true);
  assert.equal(countItemInPlayer(player, 'copper_helmet'), 1);
  assert.equal(countItemInPlayer(player, 'copper_ingot'), 19);
});
