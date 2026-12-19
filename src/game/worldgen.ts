import { BLOCK_BY_ID, BLOCK_BY_KEY } from './registry';
import { SmpEvent, DimensionId } from './types';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 64;
export const SEA_LEVEL = 22;

export type BiomeId = 'plains' | 'forest' | 'desert' | 'snowy' | 'mountains' | 'ocean' | 'river' | 'beach' | 'taiga' | 'savanna' | 'swamp' | 'jungle' | 'cherry_grove' | 'meadow' | 'badlands' | 'mangrove_swamp' | 'dark_forest' | 'mushroom_fields' | 'pale_garden' | 'birch_forest' | 'old_growth_birch_forest' | 'flower_forest' | 'sunflower_plains' | 'snowy_plains' | 'ice_spikes' | 'old_growth_pine_taiga' | 'old_growth_spruce_taiga' | 'deep_ocean' | 'frozen_ocean' | 'stony_shore' | 'windswept_hills' | 'windswept_forest' | 'windswept_savanna';

export const BIOME_LABELS: Record<BiomeId, string> = {
  plains: 'Grasslands',
  forest: 'Oak Forest',
  desert: 'Golden Desert',
  snowy: 'Frost Tundra',
  mountains: 'Highland Peaks',
  ocean: 'Great Sea',
  river: 'Winding River',
  beach: 'Coastal Beach',
  taiga: 'Taiga Forest',
  savanna: 'Dry Savanna',
  swamp: 'Swamplands',
  jungle: 'Dense Jungle',
  cherry_grove: 'Cherry Grove',
  meadow: 'Mountain Meadow',
  badlands: 'Eroded Badlands',
  mangrove_swamp: 'Mangrove Swamp',
  dark_forest: 'Dark Forest',
  mushroom_fields: 'Mushroom Fields',
  pale_garden: 'Pale Garden',
  birch_forest: 'Birch Forest',
  old_growth_birch_forest: 'Old Growth Birch Forest',
  flower_forest: 'Flower Forest',
  sunflower_plains: 'Sunflower Plains',
  snowy_plains: 'Snowy Plains',
  ice_spikes: 'Ice Spikes',
  old_growth_pine_taiga: 'Old Growth Pine Taiga',
  old_growth_spruce_taiga: 'Old Growth Spruce Taiga',
  deep_ocean: 'Deep Ocean',
  frozen_ocean: 'Frozen Ocean',
  stony_shore: 'Stony Shore',
  windswept_hills: 'Windswept Hills',
  windswept_forest: 'Windswept Forest',
  windswept_savanna: 'Windswept Savanna',
};

export function hashStringSeed(seedStr: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function hash3D(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

export function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

export function valueNoise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const fz = fade(z - iz);

  const n000 = hash3D(ix, iy, iz, seed);
  const n100 = hash3D(ix + 1, iy, iz, seed);
  const n010 = hash3D(ix, iy + 1, iz, seed);
  const n110 = hash3D(ix + 1, iy + 1, iz, seed);
  const n001 = hash3D(ix, iy, iz + 1, seed);
  const n101 = hash3D(ix + 1, iy, iz + 1, seed);
  const n011 = hash3D(ix, iy + 1, iz + 1, seed);
  const n111 = hash3D(ix + 1, iy + 1, iz + 1, seed);

  const nx00 = n000 + (n100 - n000) * fx;
  const nx10 = n010 + (n110 - n010) * fx;
  const nx01 = n001 + (n101 - n001) * fx;
  const nx11 = n011 + (n111 - n011) * fx;

  const nxy0 = nx00 + (nx10 - nx00) * fy;
  const nxy1 = nx01 + (nx11 - nx01) * fy;
  return nxy0 + (nxy1 - nxy0) * fz;
}

export function getBiomeAt(wx: number, wz: number, seed: number): BiomeId {
  // Keep spawn clearing walkable and welcoming
  const distFromOrigin = Math.hypot(wx, wz);
  const temp = fbm2D(wx * 0.0085, wz * 0.0085, seed + 19, 3);
  const moist = fbm2D(wx * 0.009, wz * 0.009, seed + 73, 3);
  const cont = fbm2D(wx * 0.011, wz * 0.011, seed + 5, 3);
  const river = Math.abs(fbm2D(wx * 0.012, wz * 0.012, seed + 199, 2) - 0.5);

  if (distFromOrigin < 12) return 'plains';

  const rare = fbm2D(wx * 0.004, wz * 0.004, seed + 271, 2);
  const pale = fbm2D(wx * 0.0045, wz * 0.0045, seed + 283, 2);
  const alpine = fbm2D(wx * 0.0065, wz * 0.0065, seed + 319, 2);
  const flora = fbm2D(wx * 0.0075, wz * 0.0075, seed + 331, 2);
  const treeStyle = fbm2D(wx * 0.0055, wz * 0.0055, seed + 347, 2);

  if (cont < 0.31) {
    if (temp < 0.27) return 'frozen_ocean';
    if (cont < 0.22) return 'deep_ocean';
    return 'ocean';
  }
  if (cont < 0.35) return alpine > 0.68 ? 'stony_shore' : 'beach';
  if (river < 0.022 && cont > 0.35 && cont < 0.65) return 'river';
  if (cont > 0.71) {
    if (temp > 0.58 && moist < 0.48 && rare > 0.72) return 'windswept_savanna';
    if (alpine > 0.68) return moist > 0.55 ? 'windswept_forest' : 'windswept_hills';
    return 'mountains';
  }
  if (pale > 0.86 && cont > 0.40 && cont < 0.67 && temp > 0.36 && temp < 0.63 && moist > 0.46) return 'pale_garden';
  if (rare > 0.84 && cont > 0.36 && cont < 0.62 && moist > 0.55) return 'mushroom_fields';
  if (temp < 0.34) {
    if (rare > 0.84) return 'ice_spikes';
    return temp < 0.29 ? 'snowy_plains' : 'snowy';
  }
  if (temp < 0.43 && moist > 0.48) {
    if (rare > 0.80) return treeStyle > 0.5 ? 'old_growth_pine_taiga' : 'old_growth_spruce_taiga';
    return 'taiga';
  }
  if (temp > 0.70 && moist < 0.29 && cont > 0.42) return 'badlands';
  if (temp > 0.66 && moist < 0.48) return 'desert';
  if (temp > 0.58 && moist < 0.34) return 'savanna';
  if (moist > 0.78 && temp > 0.68) return 'mangrove_swamp';
  if (moist > 0.72 && temp > 0.45) return 'jungle';
  if (cont > 0.55 && cont < 0.71 && temp > 0.43 && temp < 0.64 && moist > 0.48) return 'cherry_grove';
  if (cont > 0.56 && cont < 0.71 && temp > 0.42 && temp < 0.62) return 'meadow';
  if (moist > 0.66 && temp > 0.4 && temp < 0.68) return 'dark_forest';
  if (moist > 0.62 && temp < 0.68) return 'swamp';
  if (flora > 0.90 && moist < 0.53) return 'sunflower_plains';
  if (moist > 0.53) {
    if (flora > 0.77) return 'flower_forest';
    if (treeStyle > 0.87) return 'old_growth_birch_forest';
    if (treeStyle > 0.68) return 'birch_forest';
    return 'forest';
  }
  return 'plains';
}

export function getTerrainHeight(wx: number, wz: number, seed: number, flatWorld = false, biomeOverride?: BiomeId): number {
  if (flatWorld) return 24;
  const distFromOrigin = Math.hypot(wx, wz);
  const cont = fbm2D(wx * 0.011, wz * 0.011, seed + 5, 3);
  const detail = fbm2D(wx * 0.045, wz * 0.045, seed + 37, 3);
  const river = Math.abs(fbm2D(wx * 0.012, wz * 0.012, seed + 199, 2) - 0.5);

  let h = 23 + (cont - 0.45) * 26 + (detail - 0.5) * 8;
  const biome = biomeOverride ?? getBiomeAt(wx, wz, seed);
  if (biome === 'swamp' || biome === 'mangrove_swamp') h -= 3.5;
  if (biome === 'deep_ocean') h -= 8;
  if (biome === 'frozen_ocean') h -= 4;
  if (biome === 'stony_shore' || biome === 'windswept_hills' || biome === 'windswept_forest' || biome === 'windswept_savanna') h += 4;
  if (biome === 'savanna') h += 1.5;
  if (biome === 'meadow' || biome === 'cherry_grove') h += 2.0;
  if (biome === 'badlands') h += (detail - 0.5) * 12 + 4;
  if (biome === 'mushroom_fields') h += 1.5;
  if (biome === 'pale_garden') h += 0.8;
  if (cont < 0.34) {
    h -= (0.34 - cont) * 32;
  } else if (cont > 0.68) {
    h += Math.pow((cont - 0.68) * 3.2, 1.55) * 18;
  }
  if (river < 0.028 && cont > 0.35 && cont < 0.66) {
    const carve = (0.028 - river) / 0.028;
    h -= carve * 6.5;
  }
  // Smooth gentle plateau right around spawn so player always spawns in open vista
  if (distFromOrigin < 14) {
    const blend = Math.max(0, 1 - distFromOrigin / 14);
    h = h * (1 - blend) + 25 * blend;
  }
  return Math.max(6, Math.min(CHUNK_HEIGHT - 10, Math.floor(h)));
}

export interface ChunkGenOptions {
  seed: number;
  caves: boolean;
  structures: boolean;
  flatWorld: boolean;
  richOres?: boolean;
  smpEvent?: SmpEvent | null;
  dimension?: DimensionId;
}

const B = (k: string) => BLOCK_BY_KEY[k].id;

/** Deterministic village-site selection; terrain suitability is checked during chunk generation. */
export function shouldGenerateVillageHamlet(cx: number, cz: number, seed: number): boolean {
  return Math.abs(cx) > 3 && Math.abs(cz) > 3 && hash2D(cx, cz, seed + 1501) > 0.994;
}


export function chunkIndex(lx: number, y: number, lz: number): number {
  return (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
}

function generateNetherChunkData(cx: number, cz: number, opts: ChunkGenOptions): Uint16Array {
  const data = new Uint16Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  const id = (key: string, fallback = 'netherrack') => BLOCK_BY_KEY[key]?.id ?? BLOCK_BY_KEY[fallback]?.id ?? 0;
  const bedrock = id('bedrock');
  const netherrack = id('netherrack');
  const lava = id('lava');
  const soulSand = id('soul_sand');
  const soulSoil = id('soul_soil', 'soul_sand');
  const basalt = id('basalt');
  const blackstone = id('blackstone');
  const glowstone = id('glowstone');
  const quartz = id('nether_quartz_ore', 'netherrack');
  const debris = id('ancient_debris');
  const crimsonNylium = id('crimson_nylium');
  const warpedNylium = id('warped_nylium', 'netherrack');
  const crimsonStem = id('crimson_stem');
  const warpedStem = id('warped_stem', 'netherrack');
  const set = (x: number, y: number, z: number, value: number) => {
    if (x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE && y >= 0 && y < CHUNK_HEIGHT) {
      data[chunkIndex(x, y, z)] = value;
    }
  };

  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const wx = cx * CHUNK_SIZE + x;
      const wz = cz * CHUNK_SIZE + z;
      const surfaceNoise = fbm2D(wx * 0.018, wz * 0.018, opts.seed + 4401, 3);
      const region = fbm2D(wx * 0.0018, wz * 0.0018, opts.seed + 4441, 2);
      const surface = Math.max(25, Math.min(37, 30 + Math.floor(surfaceNoise * 8)));
      const style = region < -0.22 ? 'soul' : region > 0.28 ? 'basalt' :
        region > 0.15 ? 'crimson' : region > 0.02 ? 'warped' : 'wastes';

      for (let y = 0; y < CHUNK_HEIGHT; y++) {
        if (y === 0 || y === CHUNK_HEIGHT - 1 || ((y === 1 || y === CHUNK_HEIGHT - 2) &&
            hash2D(wx, wz, opts.seed + y * 19) > 0.34)) {
          set(x, y, z, bedrock);
          continue;
        }
        if (y > surface) continue;

        const caveNoise = fbm2D(wx * 0.045 + y * 0.013, wz * 0.045 - y * 0.017, opts.seed + 4423, 3);
        const cave = opts.caves && y > 7 && y < surface - 2 && caveNoise > 0.34;
        if (cave) {
          if (y <= 18) set(x, y, z, lava);
          continue;
        }

        let value = netherrack;
        if (y >= surface - 1) {
          if (style === 'soul') value = hash2D(wx, wz, opts.seed + 4481) > 0.5 ? soulSand : soulSoil;
          else if (style === 'basalt') value = hash2D(wx, wz, opts.seed + 4483) > 0.45 ? basalt : blackstone;
          else if (style === 'crimson') value = crimsonNylium;
          else if (style === 'warped') value = warpedNylium;
        } else if (y >= 12 && hash2D(wx + y * 5, wz + y * 13, opts.seed + 4507) > 0.989) {
          value = quartz;
        } else if (y >= 5 && y <= 18 && hash2D(wx + y * 7, wz - y * 11, opts.seed + 4499) > 0.996) {
          value = debris;
        }
        set(x, y, z, value);
      }

      if (hash2D(wx, wz, opts.seed + 4523) > 0.992) {
        const gy = 40 + Math.floor(hash2D(wx, wz, opts.seed + 4529) * 16);
        set(x, gy, z, glowstone);
      }
      if (style === 'crimson' && hash2D(wx, wz, opts.seed + 4543) > 0.986) {
        for (let h = 1; h <= 3; h++) set(x, surface + h, z, crimsonStem);
      } else if (style === 'warped' && hash2D(wx, wz, opts.seed + 4547) > 0.986) {
        for (let h = 1; h <= 3; h++) set(x, surface + h, z, warpedStem);
      }
    }
  }

  if (cx === 0 && cz === 0) {
    // A return gate sits on a stable netherrack platform at the Nether arrival point.
    for (let z = 5; z <= 10; z++) {
      for (let x = 5; x <= 10; x++) set(x, 29, z, netherrack);
    }
    for (let y = 30; y <= 34; y++) {
      set(6, y, 8, id('obsidian'));
      set(9, y, 8, id('obsidian'));
    }
    for (let x = 6; x <= 9; x++) {
      set(x, 30, 8, id('obsidian'));
      set(x, 34, 8, id('obsidian'));
    }
    for (let y = 31; y <= 33; y++) {
      for (let x = 7; x <= 8; x++) set(x, y, 8, id('nether_portal'));
    }
  }
  return data;
}

function generateEndChunkData(cx: number, cz: number, seed: number): Uint16Array {
  const data = new Uint16Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  const endStone = BLOCK_BY_KEY.end_stone?.id ?? 0;
  const obsidian = BLOCK_BY_KEY.obsidian?.id ?? 0;
  const bedrock = BLOCK_BY_KEY.bedrock?.id ?? 0;
  const set = (x: number, y: number, z: number, value: number) => {
    if (x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE && y >= 0 && y < CHUNK_HEIGHT) {
      data[chunkIndex(x, y, z)] = value;
    }
  };

  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const wx = cx * CHUNK_SIZE + x;
      const wz = cz * CHUNK_SIZE + z;
      const distance = Math.hypot(wx, wz);
      const islandNoise = fbm2D(wx * 0.035, wz * 0.035, seed + 4601, 3);
      const edgeNoise = fbm2D(wx * 0.09, wz * 0.09, seed + 4603, 2);
      const outerField = fbm2D(wx * 0.0022, wz * 0.0022, seed + 4607, 3);
      const central = distance < 37 + islandNoise * 7;
      const outer = distance > 190 && distance < 1800 && outerField > 0.56 && edgeNoise > -0.32;
      if (!central && !outer) continue;
      const top = central ? 30 + Math.floor(islandNoise * 4) : 24 + Math.floor(edgeNoise * 5);
      const thickness = central ? 7 : 4;
      for (let y = Math.max(2, top - thickness); y <= top; y++) set(x, y, z, endStone);
    }
  }

  const pillars = [[0, -15], [13, -8], [15, 8], [0, 15], [-15, 8], [-13, -8], [8, 0], [-8, 0]] as const;
  for (const [px, pz] of pillars) {
    const lx = px - cx * CHUNK_SIZE;
    const lz = pz - cz * CHUNK_SIZE;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
    const height = 8 + Math.floor(hash2D(px, pz, seed + 4621) * 12);
    for (let y = 30; y < 30 + height; y++) set(lx, y, lz, obsidian);
  }
  if (cx === 0 && cz === 0) {
    for (let z = 5; z <= 10; z++) {
      for (let x = 5; x <= 10; x++) set(x, 30, z, endStone);
    }
    set(8, 31, 8, bedrock);
    // The central return portal is directly below the arrival pad.
    for (let z = 7; z <= 9; z++) {
      for (let x = 7; x <= 9; x++) set(x, 29, z, obsidian);
    }
    for (let z = 7; z <= 9; z++) {
      for (let x = 7; x <= 9; x++) set(x, 30, z, BLOCK_BY_KEY.end_portal?.id ?? 0);
    }
  }
  return data;
}

export function generateChunkData(cx: number, cz: number, opts: ChunkGenOptions): Uint16Array {
  if (opts.dimension === 'nether') return generateNetherChunkData(cx, cz, opts);
  if (opts.dimension === 'end') return generateEndChunkData(cx, cz, opts.seed);
  const data = new Uint16Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  const idBedrock = B('bedrock');
  const idDeepslate = B('deepslate');
  const idStone = B('stone');
  const idGranite = B('granite');
  const idDirt = B('dirt');
  const idGrass = B('grass_block');
  const idSnowGrass = B('snow_grass');
  const idSnow = B('snow_block');
  const idSand = B('sand');
  const idSandstone = B('sandstone');
  const idGravel = B('gravel');
  const idClay = B('clay');
  const idWater = B('water');
  const idLava = B('lava');
  const idIce = B('ice');
  const idCoal = B('coal_ore');
  const idIron = B('iron_ore');
  const idCopper = B('copper_ore');
  const idGold = B('gold_ore');
  const idDiamond = B('diamond_ore');
  const idEmerald = B('emerald_ore');
  const idRedstone = B('redstone_ore');
  const idLapis = B('lapis_ore');
  const idOakLog = B('oak_log');
  const idOakLeaves = B('oak_leaves');
  const idBirchLog = B('birch_log');
  const idBirchLeaves = B('birch_leaves');
  const idSpruceLog = B('spruce_log');
  const idSpruceLeaves = B('spruce_leaves');
  const idJungleLog = B('jungle_log');
  const idJungleLeaves = B('jungle_leaves');
  const idAcaciaLog = B('acacia_log');
  const idAcaciaLeaves = B('acacia_leaves');
  const idMangroveLog = B('mangrove_log');
  const idMangroveLeaves = B('mangrove_leaves');
  const idCherryLog = B('cherry_log');
  const idCherryLeaves = B('cherry_leaves');
  const idDarkOakLog = B('dark_oak_log');
  const idDarkOakLeaves = B('dark_oak_leaves');
  const idRedSand = B('red_sand');
  const idTerracotta = B('terracotta');
  const idMud = B('mud');
  const idMycelium = B('mycelium');
  const idBrownMushroom = B('brown_mushroom');
  const idRedMushroom = B('red_mushroom');
  const idPinkPetals = B('pink_petals');
  const idMangroveRoots = B('mangrove_roots');
  const idPaleOakLog = B('pale_oak_log');
  const idPaleOakLeaves = B('pale_oak_leaves');
  const idCreakingHeart = B('creaking_heart');
  const idPaleMoss = B('pale_moss_block');
  const idEyeblossomClosed = B('closed_eyeblossom');
  const idEyeblossomOpen = B('open_eyeblossom');
  const idHangingRoots = B('hanging_roots');
  const idVine = B('vine');
  const idCactus = B('cactus');
  const idTallGrass = B('tall_grass');
  const idFlowerRed = B('flower_red');
  const idFlowerGold = B('flower_gold');
  const idSugarCane = B('sugar_cane');
  const idPointedDripstone = B('pointed_dripstone');
  const idPackedIce = B('packed_ice');
  const idSunflower = B('sunflower');
  const idTuff = B('tuff');
  const idCalcite = B('calcite');
  const idAmethyst = B('amethyst_block');
  const idBuddingAmethyst = B('budding_amethyst');
  const idAmethystCluster = B('amethyst_cluster');

  const set = (lx: number, y: number, lz: number, id: number) => {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return;
    data[chunkIndex(lx, y, lz)] = id;
  };

  // UnstableSMP dedicated arena generation for fast crisp faction battles
  if (opts.smpEvent) {
    return generateSmpArenaChunk(cx, cz, opts.smpEvent, opts.seed);
  }

  const heights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
  const biomes: BiomeId[] = new Array(CHUNK_SIZE * CHUNK_SIZE);
  const oreMult = opts.richOres ? 1.4 : 1.0;

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const biome = opts.flatWorld ? 'plains' : getBiomeAt(wx, wz, opts.seed);
      const h = getTerrainHeight(wx, wz, opts.seed, opts.flatWorld, biome);
      heights[lz * CHUNK_SIZE + lx] = h;
      biomes[lz * CHUNK_SIZE + lx] = biome;

      for (let y = 0; y <= Math.max(h, SEA_LEVEL); y++) {
        if (y === 0) {
          set(lx, y, lz, idBedrock);
          continue;
        }
        if (y <= h) {
          // Caves
          if (opts.caves && !opts.flatWorld && y > 3 && y < h - 3) {
            const c1 = valueNoise3D(wx * 0.085, y * 0.11, wz * 0.085, opts.seed + 303);
            const c2 = valueNoise3D(wx * 0.14, y * 0.14, wz * 0.14, opts.seed + 409);
            if (c1 > 0.68 && c2 > 0.48) {
              // Deep cave pockets occasionally open onto small lava pools.
              if (y <= 8 && hash3D(wx, y, wz, opts.seed + 2211) > 0.94) {
                set(lx, y, lz, idLava);
              }
              continue; // air pocket cave
            }
          }

          if (y === h) {
            if (h < SEA_LEVEL) {
              set(lx, y, lz, biome === 'river' || biome === 'swamp' ? idClay : idGravel);
            } else if (biome === 'mangrove_swamp') {
              set(lx, y, lz, idMud);
            } else if (biome === 'swamp') {
              set(lx, y, lz, idClay);
            } else if (biome === 'stony_shore') {
              set(lx, y, lz, idStone);
            } else if (biome === 'badlands') {
              set(lx, y, lz, idRedSand);
            } else if (biome === 'mushroom_fields') {
              set(lx, y, lz, idMycelium);
            } else if (biome === 'pale_garden') {
              set(lx, y, lz, idPaleMoss);
            } else if (biome === 'desert' || biome === 'beach') {
              set(lx, y, lz, idSand);
            } else if (biome === 'snowy' || biome === 'snowy_plains' || biome === 'ice_spikes' || (biome === 'mountains' && h > 36)) {
              set(lx, y, lz, idSnowGrass);
            } else if ((biome === 'mountains' || biome === 'windswept_hills' || biome === 'windswept_forest' || biome === 'windswept_savanna') && h > 31) {
              set(lx, y, lz, idStone);
            } else {
              set(lx, y, lz, idGrass);
            }
          } else if (y > h - 4) {
            if (biome === 'badlands') {
              const band = Math.floor((y + hash2D(wx, wz, opts.seed + 343) * 5) / 3) % 4;
              set(lx, y, lz, band === 0 || band === 2 ? idTerracotta : idRedSand);
            } else if (biome === 'mangrove_swamp') {
              set(lx, y, lz, idMud);
            } else if (biome === 'desert' || biome === 'beach') {
              set(lx, y, lz, y === h - 3 ? idSandstone : idSand);
            } else if ((biome === 'mountains' || biome === 'windswept_hills' || biome === 'windswept_forest' || biome === 'windswept_savanna') && h > 32) {
              set(lx, y, lz, idStone);
            } else {
              set(lx, y, lz, idDirt);
            }
          } else {
            // Underground stone + granite + deepslate + ores
            const r = hash3D(wx, y, wz, opts.seed + 887);
            if (y < 9) {
              if (r < 0.025 * oreMult) set(lx, y, lz, idDiamond);
              else if (r < 0.048 * oreMult) set(lx, y, lz, idRedstone);
              else if (r < 0.068 * oreMult) set(lx, y, lz, idGold);
              else if (r < 0.082 * oreMult) set(lx, y, lz, idLapis);
              else set(lx, y, lz, idDeepslate);
            } else if (y < 18) {
              if (r < 0.032 * oreMult) set(lx, y, lz, idIron);
              else if (r < 0.052 * oreMult) set(lx, y, lz, idGold);
              else if (r < 0.068 * oreMult && biome === 'mountains') set(lx, y, lz, idEmerald);
              else if (r < 0.095 * oreMult) set(lx, y, lz, idCoal);
              else if (r > 0.90) set(lx, y, lz, idGranite);
              else set(lx, y, lz, idStone);
            } else {
              if (r < 0.038 * oreMult) set(lx, y, lz, idCoal);
              else if (r < 0.064 * oreMult) set(lx, y, lz, idCopper);
              else if (r < 0.085 * oreMult) set(lx, y, lz, idIron);
              else if (r > 0.92) set(lx, y, lz, idGranite);
              else set(lx, y, lz, idStone);
            }
          }
        } else if (y <= SEA_LEVEL && !opts.flatWorld) {
          set(lx, y, lz, (biome === 'snowy' || biome === 'snowy_plains' || biome === 'ice_spikes' || biome === 'frozen_ocean') && y === SEA_LEVEL ? idIce : idWater);
        }
      }
    }
  }

  // Small underground amethyst geodes: tuff shell, calcite ring, crystal core.
  if (opts.caves && !opts.flatWorld && hash2D(cx, cz, opts.seed + 2027) > 0.94) {
    const gx = 5 + Math.floor(hash2D(cx, cz, opts.seed + 2028) * 6);
    const gz = 5 + Math.floor(hash2D(cx, cz, opts.seed + 2029) * 6);
    const gy = 11 + Math.floor(hash2D(cx, cz, opts.seed + 2030) * 12);
    for (let dy = -5; dy <= 5; dy++) for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy * 1.15 + dz * dz);
      if (d > 4.8) continue;
      if (d > 4.05) set(gx + dx, gy + dy, gz + dz, idTuff);
      else if (d > 3.25) set(gx + dx, gy + dy, gz + dz, idCalcite);
      else if (d > 2.95) set(gx + dx, gy + dy, gz + dz, idAmethyst);
      else set(gx + dx, gy + dy, gz + dz, 0);
    }
    for (const [dx,dy,dz] of [[3,0,0],[-3,0,0],[0,3,0],[0,-3,0],[0,0,3],[0,0,-3]] as [number,number,number][]) {
      set(gx + dx, gy + dy, gz + dz, idBuddingAmethyst);
      const ix = gx + Math.sign(dx) * 2, iy = gy + Math.sign(dy) * 2, iz = gz + Math.sign(dz) * 2;
      if (hash2D(gx + dx, gz + dz, opts.seed + 2031) > 0.35) set(ix, iy, iz, idAmethystCluster);
    }
  }

  // Pointed dripstone grows from the floors of generated cave cavities.
  if (opts.caves && !opts.flatWorld) {
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = baseX + lx, wz = baseZ + lz;
        for (let y = 5; y < Math.min(38, CHUNK_HEIGHT - 2); y++) {
          const at = data[chunkIndex(lx, y, lz)];
          const below = data[chunkIndex(lx, y - 1, lz)];
          const above = data[chunkIndex(lx, y + 1, lz)];
          if (at !== 0 || above !== 0 || below === 0) continue;
          const belowBlock = BLOCK_BY_ID[below];
          if (!belowBlock?.solid || belowBlock.liquid || belowBlock.cutout || hash2D(wx, wz, opts.seed + y * 17 + 2309) < 0.988) continue;
          set(lx, y, lz, idPointedDripstone);
        }
      }
    }
  }

  // Vegetation & Trees (kept inside chunk bounds to avoid clipped seams)
  if (!opts.flatWorld) {
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        if (Math.hypot(wx, wz) < 8) continue; // open spawn vista

        const h = heights[lz * CHUNK_SIZE + lx];
        const biome = biomes[lz * CHUNK_SIZE + lx];
        if (h < SEA_LEVEL || h > CHUNK_HEIGHT - 12) continue;
        const r = hash2D(wx, wz, opts.seed + 555);

        // Ice Spikes are sparse packed-ice spires rising above snowy plains.
        if (biome === 'ice_spikes' && r > 0.965) {
          const spikeHeight = 5 + Math.floor(hash2D(wx, wz, opts.seed + 1709) * 9);
          for (let cy = 1; cy <= spikeHeight; cy++) set(lx, h + cy, lz, idPackedIce);
        }

        // Sugar cane naturally grows in short clusters beside water on sand or grass.
        if (r > 0.95 && (biome === 'swamp' || biome === 'mangrove_swamp' || biome === 'jungle' || biome === 'beach' || biome === 'plains' || biome === 'river')) {
          const adjacentWater = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz]) => {
            const nx=lx+dx, nz=lz+dz;
            return nx>=0 && nx<CHUNK_SIZE && nz>=0 && nz<CHUNK_SIZE && data[chunkIndex(nx, h, nz)]===idWater;
          });
          const groundId=data[chunkIndex(lx,h,lz)];
          if (adjacentWater && (groundId===idSand || groundId===idGrass || groundId===idDirt || groundId===idClay || groundId===idGravel)) {
            const height=1+(Math.floor(hash2D(wx,wz,opts.seed+1701)*3));
            for(let cy=1;cy<=height;cy++) set(lx,h+cy,lz,idSugarCane);
          }
        }
        if ((biome === 'desert' || biome === 'badlands') && r > 0.965) {
          const ch = 2 + (Math.floor(r * 100) % 2);
          for (let cy = 1; cy <= ch; cy++) set(lx, h + cy, lz, idCactus);
        } else if (biome === 'jungle' && r > 0.84) {
          const trunkH = 7 + Math.floor(hash2D(wx, wz, opts.seed + 701) * 3);
          for (let ty = 1; ty <= trunkH; ty++) set(lx, h + ty, lz, idJungleLog);
          for (let dy = -1; dy <= 2; dy++) {
            const rad = dy < 1 ? 2 : dy === 1 ? 2 : 1;
            for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
              if (Math.abs(dx) === rad && Math.abs(dz) === rad && hash2D(wx + dx, wz + dz, opts.seed + dy + 702) > 0.42) continue;
              if (data[chunkIndex(lx + dx, h + trunkH + dy, lz + dz)] === 0) set(lx + dx, h + trunkH + dy, lz + dz, idJungleLeaves);
            }
          }
          for (const [dx,dz] of [[-2,0],[2,0],[0,-2],[0,2]]) {
            if (hash2D(wx + dx, wz + dz, opts.seed + 703) > 0.55) for (let vy = 1; vy <= 3; vy++) set(lx + dx, h + trunkH - vy, lz + dz, idVine);
          }
        } else if (biome === 'mangrove_swamp' && r > 0.88) {
          const trunkH = 5 + Math.floor(hash2D(wx, wz, opts.seed + 704) * 2);
          for (let ty = 1; ty <= trunkH; ty++) set(lx, h + ty, lz, idMangroveLog);
          for (const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]) {
            set(lx + dx, h + 1, lz + dz, idMangroveRoots);
            if (hash2D(wx + dx, wz + dz, opts.seed + 705) > 0.4) set(lx + dx, h + 2, lz + dz, idMangroveRoots);
          }
          for (let dy = -1; dy <= 1; dy++) {
            const rad = dy === 0 ? 2 : 1;
            for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
              if (data[chunkIndex(lx + dx, h + trunkH + dy, lz + dz)] === 0) set(lx + dx, h + trunkH + dy, lz + dz, idMangroveLeaves);
            }
          }
        } else if (biome === 'cherry_grove' && r > 0.90) {
          const trunkH = 5 + Math.floor(hash2D(wx, wz, opts.seed + 706) * 2);
          for (let ty = 1; ty <= trunkH; ty++) set(lx, h + ty, lz, idCherryLog);
          for (let dy = -1; dy <= 2; dy++) {
            const rad = dy >= 1 ? 2 : 1;
            for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
              if (Math.abs(dx) === rad && Math.abs(dz) === rad && hash2D(wx + dx, wz + dz, opts.seed + dy + 707) > 0.45) continue;
              if (data[chunkIndex(lx + dx, h + trunkH + dy, lz + dz)] === 0) set(lx + dx, h + trunkH + dy, lz + dz, idCherryLeaves);
            }
          }
        } else if (biome === 'dark_forest' && r > 0.89) {
          const trunkH = 6;
          for (let ty = 1; ty <= trunkH; ty++) {
            set(lx, h + ty, lz, idDarkOakLog);
            if (ty <= trunkH - 1) set(lx + 1, h + ty, lz, idDarkOakLog);
          }
          for (let dy = -1; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && hash2D(wx + dx, wz + dz, opts.seed + dy + 708) > 0.42) continue;
            if (data[chunkIndex(lx + dx, h + trunkH + dy, lz + dz)] === 0) set(lx + dx, h + trunkH + dy, lz + dz, idDarkOakLeaves);
          }
        } else if ((biome === 'savanna' || biome === 'windswept_savanna') && r > 0.92) {
          const trunkH = 5;
          for (let ty = 1; ty <= trunkH; ty++) set(lx, h + ty, lz, idAcaciaLog);
          for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) + Math.abs(dz) > 3) continue;
            if (data[chunkIndex(lx + dx, h + trunkH, lz + dz)] === 0) set(lx + dx, h + trunkH, lz + dz, idAcaciaLeaves);
            if (Math.abs(dx) + Math.abs(dz) <= 1 && data[chunkIndex(lx + dx, h + trunkH + 1, lz + dz)] === 0) set(lx + dx, h + trunkH + 1, lz + dz, idAcaciaLeaves);
          }
        } else if (biome === 'mushroom_fields' && r > 0.78) {
          set(lx, h + 1, lz, hash2D(wx, wz, opts.seed + 709) > 0.5 ? idRedMushroom : idBrownMushroom);
        } else if (biome === 'pale_garden' && r > 0.86) {
          const trunkH = 5 + Math.floor(hash2D(wx, wz, opts.seed + 711) * 2);
          for (let ty = 1; ty <= trunkH; ty++) set(lx, h + ty, lz, idPaleOakLog);
          // Pale oak heart is embedded in the trunk; its glowing face is handled by its atlas tile.
          set(lx, h + Math.floor(trunkH / 2), lz, idCreakingHeart);
          for (let dy = -1; dy <= 2; dy++) {
            const rad = dy >= 1 ? 2 : 1;
            for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
              if (Math.abs(dx) === rad && Math.abs(dz) === rad && hash2D(wx + dx, wz + dz, opts.seed + dy + 712) > 0.38) continue;
              if (data[chunkIndex(lx + dx, h + trunkH + dy, lz + dz)] === 0) set(lx + dx, h + trunkH + dy, lz + dz, idPaleOakLeaves);
            }
          }
          if (r > 0.94) set(lx, h + 1, lz, idEyeblossomClosed);
          else if (r > 0.91) set(lx, h + 1, lz, idEyeblossomOpen);
          if (r > 0.965) for (let vy = 1; vy <= 2; vy++) set(lx + 1, h + trunkH - vy, lz, idHangingRoots);
        } else if ((['forest', 'birch_forest', 'old_growth_birch_forest', 'flower_forest', 'windswept_forest'].includes(biome) && r > (biome === 'old_growth_birch_forest' ? 0.88 : 0.915)) || (biome === 'swamp' && r > 0.965) || (biome === 'plains' && r > 0.985)) {
          const isBirch = biome === 'birch_forest' || biome === 'old_growth_birch_forest' || (biome !== 'flower_forest' && hash2D(wx, wz, opts.seed + 612) > 0.72);
          const trunkId = isBirch ? idBirchLog : idOakLog;
          const leavesId = isBirch ? idBirchLeaves : idOakLeaves;
          const trunkH = biome === 'old_growth_birch_forest' ? 7 + (Math.floor(r * 1000) % 2) : 4 + (Math.floor(r * 1000) % 2);
          for (let ty = 1; ty <= trunkH; ty++) set(lx, h + ty, lz, trunkId);
          for (let dy = -1; dy <= 2; dy++) {
            const rad = dy >= 1 ? 1 : 2;
            for (let dz = -rad; dz <= rad; dz++) {
              for (let dx = -rad; dx <= rad; dx++) {
                if (dx === 0 && dz === 0 && dy < 1) continue;
                if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && hash2D(wx + dx, wz + dz, dy + 3) > 0.45) continue;
                if (data[chunkIndex(lx + dx, h + trunkH + dy, lz + dz)] === 0) {
                  set(lx + dx, h + trunkH + dy, lz + dz, leavesId);
                }
              }
            }
          }
        } else if ((biome === 'snowy' || biome === 'snowy_plains' || biome === 'ice_spikes' || biome === 'taiga' || biome === 'old_growth_pine_taiga' || biome === 'old_growth_spruce_taiga') && r > (biome === 'taiga' || biome === 'old_growth_pine_taiga' || biome === 'old_growth_spruce_taiga' ? 0.90 : 0.945)) {
          const isOldGrowthTaiga = biome === 'old_growth_pine_taiga' || biome === 'old_growth_spruce_taiga';
          const trunkH = isOldGrowthTaiga ? 8 : biome === 'taiga' ? 6 : 5;
          for (let ty = 1; ty <= trunkH; ty++) set(lx, h + ty, lz, idSpruceLog);
          for (let dy = 0; dy <= 4; dy++) {
            const rad = dy <= 1 ? 2 : dy <= 3 ? 1 : 0;
            for (let dz = -rad; dz <= rad; dz++) {
              for (let dx = -rad; dx <= rad; dx++) {
                if (dx === 0 && dz === 0 && dy < 4) continue;
                if (Math.abs(dx) + Math.abs(dz) > rad + 1) continue;
                set(lx + dx, h + 2 + dy, lz + dz, idSpruceLeaves);
              }
            }
          }
          set(lx, h + trunkH + 2, lz, idSnow);
        } else if (['plains', 'sunflower_plains', 'forest', 'birch_forest', 'old_growth_birch_forest', 'flower_forest', 'windswept_forest', 'savanna', 'swamp', 'jungle', 'cherry_grove', 'meadow', 'mangrove_swamp', 'dark_forest', 'pale_garden'].includes(biome) && data[chunkIndex(lx, h + 1, lz)] === 0) {
          const grassChance = biome === 'jungle' ? 0.20 : biome === 'savanna' || biome === 'windswept_savanna' ? 0.035 : biome === 'swamp' || biome === 'mangrove_swamp' ? 0.055 : biome === 'flower_forest' ? 0.14 : 0.08;
          if (biome === 'sunflower_plains' && r > 0.86) set(lx, h + 1, lz, idSunflower);
          else if (biome === 'cherry_grove' && r < 0.12) set(lx, h + 1, lz, idPinkPetals);
          else if (r < grassChance) set(lx, h + 1, lz, idTallGrass);
          else if (r < grassChance + 0.015 && biome !== 'savanna') set(lx, h + 1, lz, idFlowerRed);
          else if (r < grassChance + 0.03 && biome !== 'savanna') set(lx, h + 1, lz, idFlowerGold);
        }
      }
    }
  }

  // Natural Structures (starter cabin near spawn (0, 0) + ruins in other chunks)
  if (opts.structures) {
    if (cx === 0 && cz === 0) {
      buildStarterCabin(set, 25);
    } else if (cx === 1 && cz === -1 && !opts.flatWorld) {
      const h = getTerrainHeight(baseX + 8, baseZ + 8, opts.seed, false);
      if (h >= SEA_LEVEL) buildWatchtower(set, 5, h, 5, B('stone_bricks'), B('mossy_cobble'), B('torch'));
    } else if (!opts.flatWorld && shouldGenerateVillageHamlet(cx, cz, opts.seed)) {
      const heightsInSite = heights.filter((height) => height > 0);
      const minimum = Math.min(...Array.from(heightsInSite));
      const maximum = Math.max(...Array.from(heightsInSite));
      const centerBiome = biomes[8 * CHUNK_SIZE + 8];
      const villageBiomes: BiomeId[] = [
        'plains', 'sunflower_plains', 'forest', 'birch_forest',
        'old_growth_birch_forest', 'flower_forest', 'taiga',
        'old_growth_pine_taiga', 'old_growth_spruce_taiga',
        'savanna', 'snowy', 'snowy_plains', 'meadow',
      ];
      if (minimum >= SEA_LEVEL && maximum - minimum <= 5 && villageBiomes.includes(centerBiome)) {
        const average = Math.round(heightsInSite.reduce((total, height) => total + height, 0) / heightsInSite.length);
        const groundY = Math.max(SEA_LEVEL, average);
        // Level a compact settlement footprint before placing its buildings.
        for (let lz = 1; lz < CHUNK_SIZE - 1; lz++) {
          for (let lx = 1; lx < CHUNK_SIZE - 1; lx++) {
            const oldHeight = heights[lz * CHUNK_SIZE + lx];
            if (oldHeight < groundY) {
              for (let y = oldHeight + 1; y <= groundY; y++) set(lx, y, lz, idDirt);
            } else if (oldHeight > groundY) {
              for (let y = groundY + 1; y <= oldHeight + 2; y++) set(lx, y, lz, 0);
            }
            set(lx, groundY, lz, idGrass);
          }
        }
        buildVillageHamlet(set, groundY);
      }
    } else if (!opts.flatWorld && Math.abs(cx) > 1 && Math.abs(cz) > 1 && hash2D(cx, cz, opts.seed + 1201) > 0.955) {
      const h = heights[8 * CHUNK_SIZE + 8];
      if (h >= SEA_LEVEL + 1) buildRuinedPortal(set, 5, h, 5);
    } else if (!opts.flatWorld && Math.abs(cx) > 1 && Math.abs(cz) > 1 && hash2D(cx, cz, opts.seed + 1301) > 0.94) {
      const h = heights[8 * CHUNK_SIZE + 8];
      if (h >= SEA_LEVEL + 1) buildStoneCircle(set, 5, h, 5);
    } else if (!opts.flatWorld && Math.abs(cx) > 0 && Math.abs(cz) > 0 && hash2D(cx, cz, opts.seed + 911) > 0.86) {
      const h = heights[8 * CHUNK_SIZE + 8];
      const biome = biomes[8 * CHUNK_SIZE + 8];
      if (h >= SEA_LEVEL + 1) {
        if (biome === 'desert') {
          buildDesertObelisk(set, 7, h, 7);
        } else {
          buildWatchtower(set, 5, h, 5, B('cobblestone'), B('mossy_cobble'), B('lantern'));
        }
      }
    }
  }

  // Deterministic travel portals are generated in separate, discoverable chunks.
  // Clamp their floor height so the complete structures always fit below the build limit.
  if (!opts.flatWorld && cx === 2 && cz === 0) {
    const groundY = Math.min(heights[8 * CHUNK_SIZE + 8], CHUNK_HEIGHT - 7);
    const obsidian = B('obsidian');
    const portal = B('nether_portal');
    if (groundY > 4) {
      // Standard four-wide, five-high frame with a two-by-three opening.
      for (let y = 1; y <= 5; y++) {
        set(6, groundY + y, 8, obsidian);
        set(9, groundY + y, 8, obsidian);
      }
      for (let x = 6; x <= 9; x++) {
        set(x, groundY + 1, 8, obsidian);
        set(x, groundY + 5, 8, obsidian);
      }
      for (let y = 2; y <= 4; y++) {
        for (let x = 7; x <= 8; x++) set(x, groundY + y, 8, portal);
      }
    }
  }

  if (!opts.flatWorld && cx === 6 && cz === 6) {
    const groundY = Math.min(heights[8 * CHUNK_SIZE + 8], CHUNK_HEIGHT - 3);
    const frame = B('end_portal_frame');
    const portal = B('end_portal');
    if (groundY > 4) {
      // A compact, already-awakened portal ring so the End is reachable.
      for (let z = 5; z <= 11; z++) {
        for (let x = 5; x <= 11; x++) {
          const edge = x === 5 || x === 11 || z === 5 || z === 11;
          if (edge) set(x, groundY + 1, z, frame);
          else if (x >= 7 && x <= 9 && z >= 7 && z <= 9) set(x, groundY + 1, z, portal);
        }
      }
      // Stable stone approach around the portal ring.
      for (let z = 4; z <= 12; z++) {
        for (let x = 4; x <= 12; x++) {
          if (data[chunkIndex(x, groundY, z)] === 0) set(x, groundY, z, B('stone_bricks'));
        }
      }
    }
  }


  return data;
}

function buildRuinedPortal(
  set: (lx: number, y: number, lz: number, id: number) => void,
  x0: number,
  groundY: number,
  z0: number
) {
  const obsidian = B('obsidian');
  const netherrack = B('netherrack');
  const magma = B('magma_block');
  const gold = B('gold_block');
  // A weathered, deliberately incomplete portal frame.
  for (let y = 0; y <= 4; y++) {
    if (y !== 2) {
      set(x0, groundY + y, z0, obsidian);
      set(x0 + 4, groundY + y, z0, obsidian);
    }
  }
  for (let x = 1; x <= 3; x++) {
    if (x !== 2) {
      set(x0 + x, groundY, z0, obsidian);
      set(x0 + x, groundY + 4, z0, obsidian);
    }
  }
  set(x0 + 2, groundY + 1, z0, magma);
  set(x0 - 1, groundY, z0, netherrack);
  set(x0 + 5, groundY, z0, netherrack);
  set(x0 + 1, groundY + 1, z0 + 1, gold);
  set(x0 + 3, groundY + 1, z0 - 1, gold);
  set(x0 + 2, groundY, z0 + 1, netherrack);
}

function buildStoneCircle(
  set: (lx: number, y: number, lz: number, id: number) => void,
  x0: number,
  groundY: number,
  z0: number
) {
  const stone = B('stone_bricks');
  const mossy = B('mossy_cobble');
  const lantern = B('lantern');
  for (let i = 0; i < 12; i++) {
    const angle = (Math.PI * 2 * i) / 12;
    const x = x0 + Math.round(Math.cos(angle) * 4);
    const z = z0 + Math.round(Math.sin(angle) * 4);
    set(x, groundY, z, i % 3 === 0 ? mossy : stone);
    if (i % 3 === 0) set(x, groundY + 1, z, lantern);
  }
  set(x0, groundY, z0, mossy);
  set(x0, groundY + 1, z0, stone);
}

function buildStarterCabin(set: (lx: number, y: number, lz: number, id: number) => void, groundY: number) {
  const planks = B('oak_planks');
  const log = B('oak_log');
  const cobble = B('cobblestone');
  const glass = B('glass');
  const craft = B('crafting_table');
  const furnace = B('furnace');
  const chest = B('chest');
  const lantern = B('lantern');
  const wheat = B('wheat_crop');
  const farm = B('farmland');
  const water = B('water');

  // Cozy 7x6 frontier workshop standing beside the spawn vista
  const x0 = 5, z0 = 2;
  for (let z = 0; z < 6; z++) {
    for (let x = 0; x < 7; x++) {
      // Floor & foundation down to sloped ground
      set(x0 + x, groundY, z0 + z, cobble);
      for (let fy = groundY - 1; fy >= groundY - 4; fy--) {
        set(x0 + x, fy, z0 + z, cobble);
      }
      // Clear interior
      for (let y = 1; y <= 5; y++) set(x0 + x, groundY + y, z0 + z, 0);
      const isCorner = (x === 0 || x === 6) && (z === 0 || z === 5);
      const isWall = x === 0 || x === 6 || z === 0 || z === 5;
      const isDoor = z === 5 && x === 3;
      const isWindow = ((x === 0 || x === 6) && z >= 2 && z <= 3) || (z === 0 && x >= 2 && x <= 4);

      if (isWall && !isDoor) {
        for (let y = 1; y <= 3; y++) {
          if (isCorner) set(x0 + x, groundY + y, z0 + z, log);
          else if (y === 2 && isWindow) set(x0 + x, groundY + y, z0 + z, glass);
          else set(x0 + x, groundY + y, z0 + z, planks);
        }
      }
      // Roof
      set(x0 + x, groundY + 4, z0 + z, B('spruce_planks'));
      if (z >= 1 && z <= 4) set(x0 + x, groundY + 5, z0 + z, B('spruce_planks'));
    }
  }
  // Functional interior stations
  set(x0 + 1, groundY + 1, z0 + 1, craft);
  set(x0 + 2, groundY + 1, z0 + 1, furnace);
  set(x0 + 5, groundY + 1, z0 + 1, chest);
  set(x0 + 3, groundY + 3, z0 + 3, lantern);
  // Porch lantern & stone doorway landing
  set(x0 + 2, groundY + 2, z0 + 6, B('oak_log'));
  set(x0 + 2, groundY + 3, z0 + 6, lantern);
  set(x0 + 3, groundY, z0 + 6, cobble);
  set(x0 + 3, groundY, z0 + 7, cobble);
  for (let fy = groundY - 1; fy >= groundY - 3; fy--) {
    set(x0 + 3, fy, z0 + 6, cobble);
    set(x0 + 3, fy, z0 + 7, cobble);
  }

  // Small starter farm plot beside cabin (with earthen base so it never floats)
  const dirt = B('dirt');
  for (let fx = 1; fx <= 4; fx++) {
    for (let fy = groundY - 1; fy >= groundY - 3; fy--) {
      set(fx, fy, 9, dirt);
      set(fx, fy, 10, dirt);
      set(fx, fy, 11, dirt);
    }
    set(fx, groundY, 9, farm);
    set(fx, groundY + 1, 9, wheat);
    set(fx, groundY, 10, water);
    set(fx, groundY, 11, farm);
    set(fx, groundY + 1, 11, wheat);
  }
}

function buildWatchtower(
  set: (lx: number, y: number, lz: number, id: number) => void,
  x0: number,
  groundY: number,
  z0: number,
  wallId: number,
  accentId: number,
  lightId: number
) {
  for (let y = 0; y <= 9; y++) {
    for (let z = 0; z < 5; z++) {
      for (let x = 0; x < 5; x++) {
        const edge = x === 0 || x === 4 || z === 0 || z === 4;
        if (y === 0) set(x0 + x, groundY, z0 + z, wallId);
        else if (y === 9) {
          if (edge && (x + z) % 2 === 0) set(x0 + x, groundY + y, z0 + z, accentId);
        } else if (edge) {
          if (y === 2 && z === 4 && x === 2) continue; // doorway
          if (y === 5 && (x === 2 || z === 2)) continue; // arrow slits
          set(x0 + x, groundY + y, z0 + z, (x + y + z) % 5 === 0 ? accentId : wallId);
        }
      }
    }
  }
  set(x0 + 2, groundY + 8, z0 + 2, lightId);
}

function buildVillageHamlet(
  set: (lx: number, y: number, lz: number, id: number) => void,
  groundY: number
) {
  const oakPlanks = B('oak_planks');
  const oakLog = B('oak_log');
  const cobble = B('cobblestone');
  const glass = B('glass');
  const water = B('water');
  const wheat = B('wheat_crop');
  const farmland = B('farmland');
  const fence = B('oak_fence');
  const door = B('oak_door');
  const lantern = B('lantern');
  const composter = B('composter');
  const barrel = B('barrel');

  const house = (x0: number, z0: number, accent: number) => {
    for (let z = 0; z < 6; z++) {
      for (let x = 0; x < 6; x++) {
        const edge = x === 0 || x === 5 || z === 0 || z === 5;
        const corner = (x === 0 || x === 5) && (z === 0 || z === 5);
        set(x0 + x, groundY, z0 + z, cobble);
        for (let y = 1; y <= 3; y++) {
          if (!edge) {
            set(x0 + x, groundY + y, z0 + z, 0);
          } else if (z === 5 && x === 2 && y <= 2) {
            set(x0 + x, groundY + y, z0 + z, y === 1 ? door : 0);
          } else if (y === 2 && ((x === 0 || x === 5) && z === 2 || z === 0 && x === 2 || z === 5 && x === 3)) {
            set(x0 + x, groundY + y, z0 + z, glass);
          } else {
            set(x0 + x, groundY + y, z0 + z, corner ? oakLog : (y === 1 ? oakPlanks : accent));
          }
        }
        set(x0 + x, groundY + 4, z0 + z, oakPlanks);
      }
    }
    for (let x = 1; x <= 4; x++) {
      set(x0 + x, groundY + 5, z0 + 1, oakPlanks);
      set(x0 + x, groundY + 5, z0 + 4, oakPlanks);
    }
    set(x0 + 1, groundY + 1, z0 + 1, barrel);
    set(x0 + 4, groundY + 1, z0 + 1, composter);
    set(x0 + 3, groundY + 3, z0 + 3, lantern);
  };

  house(1, 1, oakPlanks);
  house(9, 1, B('spruce_planks'));

  // Central well with a low stone rim and water basin.
  for (let z = 9; z <= 13; z++) {
    for (let x = 9; x <= 13; x++) {
      const edge = x === 9 || x === 13 || z === 9 || z === 13;
      set(x, groundY, z, edge ? cobble : water);
      if (edge) set(x, groundY + 1, z, fence);
    }
  }
  set(11, groundY + 2, 11, lantern);
  set(11, groundY + 1, 11, water);

  // Shared crop plots, central irrigation, and a narrow path.
  for (let z = 9; z <= 14; z++) {
    for (let x = 1; x <= 6; x++) {
      if (x === 3 && z >= 10 && z <= 13) set(x, groundY, z, water);
      else {
        set(x, groundY, z, farmland);
        set(x, groundY + 1, z, wheat);
      }
      if (x === 7) set(x, groundY, z, cobble);
    }
  }
  for (let x = 7; x <= 8; x++) {
    for (let z = 6; z <= 14; z++) set(x, groundY, z, cobble);
  }
}

function buildDesertObelisk(
  set: (lx: number, y: number, lz: number, id: number) => void,
  x0: number,
  groundY: number,
  z0: number
) {
  const sandS = B('sandstone');
  const gold = B('gold_block');
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      set(x0 + x, groundY + 1, z0 + z, sandS);
    }
  }
  for (let y = 2; y <= 7; y++) set(x0, groundY + y, z0, sandS);
  set(x0, groundY + 8, z0, gold);
}

// ---------------------------------------------------------------------------
// UnstableSMP Event Arena Generator (distinct visual identity per event!)
// ---------------------------------------------------------------------------
function generateSmpArenaChunk(cx: number, cz: number, event: SmpEvent, seed: number): Uint16Array {
  const data = new Uint16Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  const set = (lx: number, y: number, lz: number, id: number) => {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return;
    data[chunkIndex(lx, y, lz)] = id;
  };

  const style = event.mapStyle;
  const idBedrock = B('bedrock');
  const idStone = B('stone');
  const idStoneBrick = B('stone_bricks');
  const idMossy = B('mossy_cobble');
  const idGrass = B('grass_block');
  const idSand = B('sand');
  const idSnow = B('snow_block');
  const idObsidian = B('obsidian');
  const idCinder = B('cinder_rock');
  const idVoid = B('end_stone');
  const idPurpur = B('void_brick');
  const idWater = B('water');
  const idPlanks = B('oak_planks');
  const idLantern = B('lantern');
  const idGlow = B('glowstone');
  const idWoolLaw = B('wool_royal');
  const idWoolNull = B('wool_obsidian');
  const idWoolMafia = B('wool_emerald');
  const idWoolRed = B('wool_crimson');

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const dist = Math.hypot(wx, wz);
      set(lx, 0, lz, idBedrock);

      let floorTop = 22;
      let topId = idGrass;
      let fillId = idStone;
      let subWater = false;

      if (style === 'farlands_rift') {
        topId = dist < 14 ? idVoid : idCinder;
        fillId = idObsidian;
        floorTop = 22 + Math.floor(Math.sin(wx * 0.14) * 2 + Math.cos(wz * 0.14) * 2);
      } else if (style === 'shadow_citadel' || style === 'mist_gorge') {
        topId = (Math.abs(wx) + Math.abs(wz)) % 5 === 0 ? idMossy : idStoneBrick;
        fillId = B('deepslate');
        floorTop = 22;
      } else if (style === 'great_sea') {
        const island = dist < 11 || Math.hypot(wx + 18, wz) < 8 || Math.hypot(wx - 18, wz) < 8;
        if (island) {
          topId = dist < 4 ? idPlanks : idSand;
          fillId = B('sandstone');
          floorTop = 22;
        } else if (Math.abs(wz) <= 1 && Math.abs(wx) <= 18) {
          topId = idPlanks;
          floorTop = 22;
          subWater = true;
        } else {
          floorTop = 18;
          topId = idSand;
          subWater = true;
        }
      } else if (style === 'frontier_town') {
        topId = dist < 12 ? B('cobblestone') : idSnow;
        fillId = idStone;
        floorTop = 22 + (dist > 26 ? Math.floor((dist - 26) * 0.35) : 0);
      } else if (style === 'royal_keep' || style === 'final_citadel' || style === 'law_courtyard') {
        topId = dist < 10 ? idStoneBrick : (dist < 22 ? idGrass : idStoneBrick);
        fillId = idStone;
        floorTop = dist < 6 && style === 'royal_keep' ? 24 : 22;
      } else {
        topId = dist < 12 ? idStoneBrick : idGrass;
        fillId = idStone;
        floorTop = 22 + Math.floor(fbm2D(wx * 0.04, wz * 0.04, seed + 13, 2) * 3);
      }

      for (let y = 1; y <= floorTop; y++) {
        set(lx, y, lz, y === floorTop ? topId : fillId);
      }
      if (subWater) {
        for (let y = floorTop + 1; y <= 21; y++) {
          if (data[chunkIndex(lx, y, lz)] === 0) set(lx, y, lz, idWater);
        }
      }

      // Dramatic perimeter monoliths & faction banner towers at natural intervals
      if (dist >= 24 && dist <= 26 && (Math.abs(wx) % 8 === 0 || Math.abs(wz) % 8 === 0)) {
        const pillarH = 6 + (Math.abs(wx + wz) % 4);
        const pillarMat = style === 'farlands_rift' ? idPurpur : style === 'prison_vault' ? idObsidian : idStoneBrick;
        for (let py = 1; py <= pillarH; py++) {
          set(lx, floorTop + py, lz, py === pillarH ? idGlow : pillarMat);
        }
      }

      // Faction banner markers in arena center quadrants
      if ((Math.abs(wx) === 12 && Math.abs(wz) === 12) || (Math.abs(wx) === 0 && Math.abs(wz) === 14)) {
        const bannerId =
          wx < 0 ? idWoolLaw : wz > 0 ? idWoolNull : wx > 0 ? idWoolRed : idWoolMafia;
        for (let py = 1; py <= 4; py++) {
          set(lx, floorTop + py, lz, py >= 3 ? bannerId : idStoneBrick);
        }
        set(lx, floorTop + 5, lz, idLantern);
      }

      // Tactical cover barricades inside arena
      const isCover =
        (Math.abs(wx) === 7 && Math.abs(wz) <= 2) ||
        (Math.abs(wz) === 7 && Math.abs(wx) <= 2);
      if (isCover && dist > 3) {
        set(lx, floorTop + 1, lz, style === 'farlands_rift' ? idObsidian : idStoneBrick);
        if (Math.abs(wx) <= 1 || Math.abs(wz) <= 1) {
          set(lx, floorTop + 2, lz, style === 'prison_vault' ? B('iron_block') : idPlanks);
        }
      }
    }
  }

  return data;
}
