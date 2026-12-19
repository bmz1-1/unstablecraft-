import { ResourcePackId } from './types';
import { BLOCKS, ITEMS } from './registry';

// ---------------------------------------------------------------------------
// Deterministic 16x16 Pixel-Art Texture Atlas Generator
// Zero random noise, zero blurry gradients, zero AI-looking plastic surfaces.
// Every tile is crafted on a 16x16 grid with restrained, natural palettes and
// consistent upper-left directional lighting.
// ---------------------------------------------------------------------------

export const TILE_SIZE = 16;
export const ATLAS_COLS = 16;
export const ATLAS_ROWS = 128; // block and item icon atlas capacity
export const ATLAS_WIDTH = TILE_SIZE * ATLAS_COLS;
export const ATLAS_HEIGHT = TILE_SIZE * ATLAS_ROWS;

// Deterministic pixel hash for repeatable natural patterns
function h(x: number, y: number, seed = 1): number {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  n = n ^ (n >> 16);
  return (n >>> 0) / 4294967295;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function shiftHex(hex: string, delta: number): string {
  const c = parseInt(hex.slice(1), 16);
  const r = clampByte(((c >> 16) & 255) + delta);
  const g = clampByte(((c >> 8) & 255) + delta);
  const b = clampByte((c & 255) + delta);
  return `rgb(${r},${g},${b})`;
}

interface PackPalette {
  grass: [string, string, string, string];
  dirt: [string, string, string, string];
  stone: [string, string, string, string];
  oakPlank: [string, string, string];
  sand: [string, string, string];
  water: string;
  leaves: [string, string, string];
}

const PACK_PALETTES: Record<ResourcePackId, PackPalette> = {
  natural: {
    grass: ['#5ca33b', '#6cb848', '#7ecc56', '#4c8c30'],
    dirt: ['#7a5436', '#8c6240', '#9d714b', '#634329'],
    stone: ['#767c80', '#878d91', '#999fa3', '#5f6569'],
    oakPlank: ['#a9814c', '#bd9259', '#8a6639'],
    sand: ['#d8c78d', '#e4d49e', '#c9b67b'],
    water: 'rgba(48, 134, 212, 0.72)',
    leaves: ['#478531', '#589c3f', '#366b24'],
  },
  crisp: {
    grass: ['#407b3f', '#4e8f4b', '#60a35a', '#356834'],
    dirt: ['#614530', '#705139', '#805e43', '#503827'],
    stone: ['#727a82', '#868f98', '#98a1ab', '#5d656d'],
    oakPlank: ['#a37e4e', '#ba9460', '#87663d'],
    sand: ['#cfc091', '#ded0a2', '#bfb080'],
    water: 'rgba(46, 134, 186, 0.70)',
    leaves: ['#356b38', '#448246', '#28542a'],
  },
  warm_earth: {
    grass: ['#6c7a32', '#7f8f3d', '#94a34d', '#586426'],
    dirt: ['#6f4428', '#825031', '#945f3e', '#59341d'],
    stone: ['#736b62', '#857d73', '#978e84', '#5f5850'],
    oakPlank: ['#8b5d34', '#a16e40', '#704926'],
    sand: ['#d1ad71', '#dfbe82', '#bfa060'],
    water: 'rgba(62, 116, 145, 0.74)',
    leaves: ['#647329', '#7d8f34', '#4b571e'],
  },
};

export interface AtlasData {
  canvas: HTMLCanvasElement;
  uvMap: Record<string, [number, number, number, number]>; // [u0, v0, u1, v1]
  tileDataUrls: Record<string, string>;
}

const BASE_TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'cobblestone', 'bedrock', 'sand', 'sandstone_top',
  'sandstone_side', 'gravel', 'water', 'oak_log_side', 'oak_log_top', 'oak_planks', 'oak_leaves', 'birch_leaves', 'birch_log_side',
  'birch_log_top', 'birch_planks', 'spruce_log_side', 'spruce_log_top', 'spruce_leaves', 'spruce_planks', 'glass', 'coal_ore',
  'iron_ore', 'copper_ore', 'gold_ore', 'diamond_ore', 'emerald_ore', 'redstone_ore', 'lapis_ore', 'snow',
  'snow_side', 'ice', 'deepslate', 'granite', 'stone_bricks', 'bricks', 'bookshelf', 'crafting_top',
  'crafting_side', 'furnace_top', 'furnace_front', 'chest_top', 'chest_front', 'glowstone', 'lantern', 'torch',
  'obsidian', 'cinder_rock', 'crimson_stone', 'end_stone', 'void_brick', 'spark_lamp', 'piston_top', 'piston_side',
  'cactus_top', 'cactus_side', 'tall_grass', 'flower_red', 'flower_gold', 'farmland', 'wheat_crop', 'iron_block',
  'gold_block', 'diamond_block', 'clay', 'mossy_cobble', 'wool_crimson', 'wool_obsidian', 'wool_royal', 'wool_emerald',
  'moss_block', 'podzol', 'coarse_dirt', 'mycelium', 'packed_ice', 'blue_ice', 'netherrack', 'soul_sand', 'soul_soil', 'magma_block', 'quartz_block', 'prismarine', 'terracotta', 'pumpkin', 'melon', 'hay_block', 'netherrack_bricks', 'purpur_block', 'red_sand', 'smithing_table_top', 'smithing_table_side', 'ancient_debris',
  'andesite', 'diorite', 'polished_granite', 'polished_diorite', 'polished_andesite', 'calcite', 'tuff', 'dripstone_block', 'amethyst_block', 'copper_block', 'raw_iron_block', 'raw_copper_block', 'raw_gold_block', 'mossy_stone_bricks', 'cracked_stone_bricks', 'chiseled_stone_bricks', 'blackstone', 'polished_blackstone', 'basalt', 'crying_obsidian', 'sugar_cane', 'tnt_top', 'tnt_bottom', 'tnt_side', 'fire', 'budding_amethyst', 'amethyst_cluster'
];

// Dedicated atlas slot for every expanded block texture.
export const TILE_NAMES = Array.from(new Set([...BASE_TILE_NAMES, ...BLOCKS.map((block) => block.key), ...ITEMS.filter((item) => !item.blockId).map((item) => `item_${item.key}`)]));

function drawTile(
  ctx: CanvasRenderingContext2D,
  name: string,
  ox: number,
  oy: number,
  pal: PackPalette
) {
  const px = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, 1, 1);
  };
  const fillAll = (color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox, oy, 16, 16);
  };

  // Helper: natural soil base
  const drawDirt = (seed = 1) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const r = h(x, y, seed);
        let col = pal.dirt[1];
        if (r < 0.2) col = pal.dirt[0];
        else if (r < 0.36) col = pal.dirt[2];
        else if (r > 0.90) col = pal.dirt[3];
        // subtle horizontal pebble pairs
        if (r > 0.94) {
          px(x, y, pal.stone[0]);
        } else {
          px(x, y, col);
        }
      }
    }
  };

  // Helper: stratified natural stone
  const drawStone = (base = pal.stone, seed = 7) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const band = Math.sin((y + Math.sin(x * 0.6 + seed) * 0.8) * 1.1);
        const r = h(x, y, seed);
        let col = base[1];
        if (band < -0.55 || r < 0.14) col = base[0];
        else if (band > 0.62 && r > 0.45) col = base[2];
        if (r > 0.91 && (x + y) % 2 === 0) col = base[3];
        px(x, y, col);
      }
    }
    // restrained diagonal fracture hints
    px(3, 4, base[3]); px(4, 4, base[3]); px(5, 5, base[3]);
    px(10, 11, base[3]); px(11, 11, base[3]); px(12, 12, base[0]);
    px(2, 12, base[2]); px(3, 12, base[2]);
    px(11, 2, base[2]); px(12, 3, base[2]);
  };

  // Helper: integrated ore vein inside stone crevices
  const drawOre = (oreMain: string, oreBright: string, oreShadow: string, seed: number) => {
    drawStone(pal.stone, 7);
    const clusters: [number, number][] = [
      [3, 3], [4, 3], [4, 4],
      [10, 4], [11, 4], [11, 5],
      [5, 10], [6, 10], [6, 11], [5, 11],
      [12, 12], [11, 12],
      [2, 7], [13, 8],
    ];
    for (const [cx, cy] of clusters) {
      const r = h(cx, cy, seed);
      if (r < 0.82) {
        // crevice shadow directly below-right
        if (cx + 1 < 16 && cy + 1 < 16) px(cx + 1, cy + 1, pal.stone[3]);
        px(cx, cy, r < 0.25 ? oreBright : r > 0.65 ? oreShadow : oreMain);
      }
    }
  };

  // Helper: wooden planks with believable grain and plank seams
  const drawPlanks = (colors: [string, string, string], seed: number) => {
    for (let y = 0; y < 16; y++) {
      const plankRow = Math.floor(y / 4);
      const localY = y % 4;
      const jointX = (plankRow * 5 + 3 + seed) % 14 + 1;
      for (let x = 0; x < 16; x++) {
        if (localY === 3 || x === jointX) {
          px(x, y, colors[2]); // recessed seam
        } else if (localY === 0) {
          px(x, y, shiftHex(colors[1], h(x, y, seed) > 0.5 ? 6 : 0)); // upper bevel highlight
        } else {
          const wave = Math.sin(x * 0.45 + plankRow * 2.1 + seed);
          px(x, y, wave > 0.55 ? colors[1] : wave < -0.55 ? colors[0] : shiftHex(colors[0], 10));
        }
      }
    }
  };

  // Helper: log bark side
  const drawLogSide = (dark: string, mid: string, light: string, seed: number) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const ridge = (x + Math.floor(h(x, y >> 1, seed) * 2)) % 3;
        let col = ridge === 0 ? dark : ridge === 1 ? mid : light;
        if (h(x, y, seed + 3) > 0.85) col = dark;
        if (x === 0 || x === 15) col = dark;
        px(x, y, col);
      }
    }
  };

  // Helper: log cut ring top
  const drawLogTop = (bark: string, outerWood: string, heartwood: string) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        if (d >= 6.5) px(x, y, bark);
        else if (d >= 5.2 || (d >= 2.8 && d <= 3.7)) px(x, y, outerWood);
        else px(x, y, heartwood);
      }
    }
  };

  switch (name) {
    case 'grass_top': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 2);
          let col = pal.grass[1];
          if (r < 0.22) col = pal.grass[0];
          else if (r > 0.72) col = pal.grass[2];
          else if (r > 0.90) col = pal.grass[3];
          // delicate turf tufts
          if (h(x, y - 1, 9) > 0.88 && y > 0) col = pal.grass[2];
          px(x, y, col);
        }
      }
      break;
    }
    case 'grass_side': {
      drawDirt(1);
      for (let x = 0; x < 16; x++) {
        const hang = 3 + Math.floor(h(x, 0, 5) * 3);
        for (let y = 0; y < hang; y++) {
          const isTip = y === hang - 1;
          const r = h(x, y, 12);
          px(x, y, isTip ? pal.grass[3] : y === 0 ? pal.grass[2] : r > 0.5 ? pal.grass[1] : pal.grass[0]);
        }
        if (hang < 16) px(x, hang, pal.dirt[3]); // contact shadow under turf lip
      }
      break;
    }
    case 'dirt':
      drawDirt(1);
      break;
    case 'stone':
      drawStone(pal.stone, 7);
      break;
    case 'cobblestone': {
      fillAll(pal.stone[3]);
      // Hand-fitted rounded stones with recessed mortar
      const stones = [
        [0, 0, 6, 4], [7, 0, 8, 5], [0, 5, 4, 5], [5, 5, 6, 4], [12, 6, 4, 4],
        [0, 11, 7, 5], [8, 10, 8, 6],
      ];
      for (let i = 0; i < stones.length; i++) {
        const [sx, sy, sw, sh] = stones[i];
        const shade = (i % 3) * 7 - 6;
        for (let y = sy; y < Math.min(16, sy + sh); y++) {
          for (let x = sx; x < Math.min(16, sx + sw); x++) {
            const onEdge = x === sx + sw - 1 || y === sy + sh - 1;
            const onTopLeft = x === sx || y === sy;
            if (onEdge) px(x, y, pal.stone[3]);
            else if (onTopLeft) px(x, y, shiftHex(pal.stone[2], shade));
            else px(x, y, shiftHex(pal.stone[1], shade + (h(x, y, i) > 0.7 ? -6 : 0)));
          }
        }
      }
      break;
    }
    case 'bedrock': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 41);
          px(x, y, r < 0.28 ? '#232629' : r < 0.58 ? '#3a3e42' : r < 0.85 ? '#4c5156' : '#5e6369');
        }
      }
      break;
    }
    case 'sand': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ripple = Math.sin((y + Math.sin(x * 0.4) * 0.7) * 0.9);
          const r = h(x, y, 17);
          px(x, y, ripple > 0.45 && r > 0.35 ? pal.sand[1] : r < 0.22 ? pal.sand[2] : pal.sand[0]);
        }
      }
      break;
    }
    case 'sandstone_top': {
      fillAll(pal.sand[1]);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (x === 0 || y === 0) px(x, y, pal.sand[0]);
          else if (x === 15 || y === 15) px(x, y, pal.sand[2]);
          else px(x, y, h(x, y, 19) > 0.7 ? pal.sand[0] : pal.sand[1]);
        }
      }
      break;
    }
    case 'sandstone_side': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (y === 0 || y === 1) px(x, y, pal.sand[1]);
          else if (y === 2 || y === 13) px(x, y, pal.sand[2]);
          else if (y > 2 && y < 6) px(x, y, (x % 4 === 0) ? pal.sand[2] : pal.sand[0]);
          else px(x, y, (h(x, y, 21) > 0.7) ? pal.sand[2] : pal.sand[0]);
        }
      }
      break;
    }
    case 'gravel': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 27);
          px(x, y, r < 0.25 ? '#666360' : r < 0.55 ? '#827e79' : r < 0.85 ? '#96918c' : '#575350');
        }
      }
      break;
    }
    case 'water': {
      fillAll(pal.water);
      ctx.fillStyle = 'rgba(130, 190, 224, 0.35)';
      for (let x = 0; x < 16; x += 2) {
        const wy = Math.floor(Math.sin(x * 0.6) * 1.4 + 4);
        ctx.fillRect(ox + x, oy + wy, 2, 1);
        ctx.fillRect(ox + ((x + 5) % 15), oy + ((wy + 7) % 15), 2, 1);
      }
      break;
    }
    case 'oak_log_side':
      drawLogSide('#4d3621', '#664a2f', '#785838', 3);
      break;
    case 'oak_log_top':
      drawLogTop('#4d3621', '#8f6b43', '#b38d5e');
      break;
    case 'oak_planks':
      drawPlanks(pal.oakPlank, 1);
      break;
    case 'birch_log_side': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 31);
          px(x, y, r > 0.88 && x > 1 && x < 14 ? '#3c3b36' : r < 0.2 ? '#c4c0b4' : '#dcd8ce');
        }
      }
      // horizontal bark dashes
      ctx.fillStyle = '#383631';
      ctx.fillRect(ox + 2, oy + 3, 4, 1);
      ctx.fillRect(ox + 9, oy + 7, 5, 1);
      ctx.fillRect(ox + 3, oy + 12, 3, 1);
      ctx.fillRect(ox + 11, oy + 13, 3, 1);
      break;
    }
    case 'birch_log_top':
      drawLogTop('#b8b4a8', '#c4ab7e', '#dec9a0');
      break;
    case 'birch_planks':
      drawPlanks(['#bfa87e', '#d6c298', '#9c865e'], 4);
      break;
    case 'spruce_log_side':
      drawLogSide('#2d1f14', '#402c1d', '#543b27', 9);
      break;
    case 'spruce_log_top':
      drawLogTop('#2d1f14', '#63472d', '#7d5c3d');
      break;
    case 'spruce_planks':
      drawPlanks(['#63472b', '#755636', '#4a341f'], 6);
      break;
    case 'oak_leaves': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 13);
          if (r < 0.14 && (x + y) % 2 === 0) continue; // crisp leaf perforation
          px(x, y, r < 0.36 ? pal.leaves[2] : r < 0.74 ? pal.leaves[0] : pal.leaves[1]);
        }
      }
      break;
    }
    case 'birch_leaves': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 131);
          if (r < 0.12 && (x + y) % 2 === 0) continue;
          px(x, y, r < 0.34 ? '#718d3e' : r < 0.72 ? '#91aa50' : '#afc46a');
        }
      }
      break;
    }
    case 'spruce_leaves': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 22);
          if (r < 0.14 && (x + y) % 2 === 1) continue;
          px(x, y, r < 0.42 ? '#2e5735' : r < 0.78 ? '#3d6e44' : '#4f8756');
        }
      }
      break;
    }
    case 'glass': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (x === 0 || y === 0 || x === 15 || y === 15) px(x, y, 'rgba(195, 224, 232, 0.92)');
          else if ((x === 3 && y >= 3 && y <= 5) || (x === 4 && y === 3) || (x === 11 && y === 11))
            px(x, y, 'rgba(235, 248, 252, 0.75)');
          else px(x, y, 'rgba(155, 206, 224, 0.16)');
        }
      }
      break;
    }
    case 'coal_ore': drawOre('#2d3033', '#424549', '#1c1e21', 51); break;
    case 'iron_ore': drawOre('#b59076', '#d1b097', '#8a6952', 52); break;
    case 'copper_ore': drawOre('#bf6b41', '#5a9e82', '#8e4a2b', 53); break;
    case 'gold_ore': drawOre('#d9b13d', '#f0cf65', '#a67f1e', 54); break;
    case 'diamond_ore': drawOre('#4bc0c9', '#8ce9f0', '#2b8a94', 55); break;
    case 'emerald_ore': drawOre('#3ca85c', '#6cd98b', '#22753c', 56); break;
    case 'redstone_ore': drawOre('#b83c32', '#e06055', '#82231c', 57); break;
    case 'lapis_ore': drawOre('#355db5', '#5d86db', '#1f3b7d', 58); break;
    case 'snow': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 61);
          px(x, y, r < 0.25 ? '#c4d2dc' : r > 0.78 ? '#dde6ec' : '#d2dde4');
        }
      }
      break;
    }
    case 'snow_side': {
      drawDirt(1);
      for (let x = 0; x < 16; x++) {
        const hang = 3 + Math.floor(h(x, 0, 62) * 3);
        for (let y = 0; y < hang; y++) {
          px(x, y, y === hang - 1 ? '#b8c8d4' : y === 0 ? '#dde6ec' : '#cfdbe3');
        }
      }
      break;
    }
    case 'ice': {
      fillAll('rgba(148, 198, 224, 0.80)');
      ctx.fillStyle = 'rgba(218, 240, 250, 0.55)';
      ctx.fillRect(ox + 2, oy + 2, 4, 1);
      ctx.fillRect(ox + 3, oy + 3, 2, 1);
      ctx.fillRect(ox + 9, oy + 10, 4, 1);
      ctx.fillRect(ox + 10, oy + 11, 2, 1);
      break;
    }
    case 'deepslate':
      drawStone(['#3b3f45', '#484d54', '#585e66', '#2c2f34'], 65);
      break;
    case 'granite':
      drawStone(['#855d4e', '#9c705f', '#ad8371', '#6e4b3d'], 67);
      break;
    case 'stone_bricks': {
      fillAll(pal.stone[3]);
      for (let row = 0; row < 4; row++) {
        const y0 = row * 4;
        const offset = (row % 2) * 4;
        for (let x = 0; x < 16; x++) {
          const isMortarX = (x + offset) % 8 === 0;
          for (let ly = 0; ly < 4; ly++) {
            const y = y0 + ly;
            if (ly === 3 || isMortarX) px(x, y, pal.stone[3]);
            else if (ly === 0 || (x + offset) % 8 === 1) px(x, y, pal.stone[2]);
            else px(x, y, shiftHex(pal.stone[1], h(x, y, 71) > 0.7 ? -6 : 0));
          }
        }
      }
      break;
    }
    case 'bricks': {
      fillAll('#b5aea2'); // pale lime mortar
      for (let row = 0; row < 4; row++) {
        const y0 = row * 4;
        const offset = (row % 2) * 4;
        for (let x = 0; x < 16; x++) {
          const isMortarX = (x + offset) % 8 === 0;
          const bcol = ((x + offset) >> 3) % 2 === 0 ? '#964e3d' : '#a65a46';
          for (let ly = 0; ly < 3; ly++) {
            if (!isMortarX) px(x, y0 + ly, ly === 0 ? shiftHex(bcol, 14) : bcol);
          }
        }
      }
      break;
    }
    case 'bookshelf': {
      drawPlanks(pal.oakPlank, 2);
      // Two book bays
      for (const by of [2, 9]) {
        ctx.fillStyle = '#29221d';
        ctx.fillRect(ox + 1, oy + by, 14, 5);
        const bookColors = ['#8c3631', '#3b5a7d', '#497343', '#a67f37', '#6a446e', '#995233'];
        let bx = 1;
        let idx = by;
        while (bx < 15) {
          const bw = bx % 3 === 0 ? 2 : 1;
          const bh = 4 + (idx % 2 === 0 ? 1 : 0);
          ctx.fillStyle = bookColors[idx % bookColors.length];
          ctx.fillRect(ox + bx, oy + by + (5 - bh), Math.min(bw, 15 - bx), bh);
          ctx.fillStyle = '#d4c398';
          ctx.fillRect(ox + bx, oy + by + (5 - bh) + 1, Math.min(bw, 15 - bx), 1);
          bx += bw;
          idx++;
        }
      }
      break;
    }
    case 'crafting_top': {
      drawPlanks(pal.oakPlank, 1);
      // Crisp 3x3 inlaid grid + steel rim corners
      ctx.fillStyle = '#5c4024';
      ctx.fillRect(ox + 2, oy + 2, 12, 12);
      for (let gy = 0; gy < 3; gy++) {
        for (let gx = 0; gx < 3; gx++) {
          ctx.fillStyle = (gx + gy) % 2 === 0 ? '#b88f5a' : '#ad8450';
          ctx.fillRect(ox + 3 + gx * 4 - (gx > 0 ? gx : 0), oy + 3 + gy * 4 - (gy > 0 ? gy : 0), 2, 2);
        }
      }
      // simple tool pegs
      px(1, 1, '#3b3e42'); px(14, 1, '#3b3e42'); px(1, 14, '#3b3e42'); px(14, 14, '#3b3e42');
      break;
    }
    case 'crafting_side': {
      drawPlanks(pal.oakPlank, 2);
      ctx.fillStyle = '#523820';
      ctx.fillRect(ox, oy, 16, 2);
      // hung saw and hammer silhouettes
      ctx.fillStyle = '#aeb5ba';
      ctx.fillRect(ox + 3, oy + 5, 3, 5);
      ctx.fillStyle = '#6b4d30';
      ctx.fillRect(ox + 4, oy + 4, 1, 2);
      ctx.fillStyle = '#aeb5ba';
      ctx.fillRect(ox + 9, oy + 5, 4, 2);
      ctx.fillStyle = '#6b4d30';
      ctx.fillRect(ox + 10, oy + 7, 1, 5);
      break;
    }
    case 'furnace_top':
      drawStone(pal.stone, 9);
      ctx.fillStyle = '#474a4d';
      ctx.fillRect(ox + 3, oy + 3, 10, 10);
      ctx.fillStyle = '#666b6e';
      ctx.fillRect(ox + 4, oy + 4, 8, 8);
      break;
    case 'furnace_front': {
      drawStone(pal.stone, 9);
      // Recessed hearth opening with ember glow
      ctx.fillStyle = '#2d3033';
      ctx.fillRect(ox + 4, oy + 3, 8, 3);
      ctx.fillRect(ox + 3, oy + 8, 10, 6);
      ctx.fillStyle = '#1b1d1f';
      ctx.fillRect(ox + 4, oy + 9, 8, 4);
      ctx.fillStyle = '#c45b2d';
      ctx.fillRect(ox + 5, oy + 11, 6, 2);
      ctx.fillStyle = '#e39e3d';
      ctx.fillRect(ox + 6, oy + 12, 4, 1);
      break;
    }
    case 'chest_top': {
      drawPlanks(pal.oakPlank, 3);
      ctx.fillStyle = '#4a3520';
      ctx.fillRect(ox, oy, 16, 1); ctx.fillRect(ox, oy + 15, 16, 1);
      ctx.fillRect(ox, oy, 1, 16); ctx.fillRect(ox + 15, oy, 1, 16);
      break;
    }
    case 'chest_front': {
      drawPlanks(pal.oakPlank, 3);
      ctx.fillStyle = '#4a3520';
      ctx.fillRect(ox, oy, 16, 1); ctx.fillRect(ox, oy + 5, 16, 1); ctx.fillRect(ox, oy + 15, 16, 1);
      ctx.fillRect(ox, oy, 1, 16); ctx.fillRect(ox + 15, oy, 1, 16);
      // Iron latch
      ctx.fillStyle = '#c2c7cc';
      ctx.fillRect(ox + 7, oy + 4, 2, 4);
      ctx.fillStyle = '#5c6064';
      ctx.fillRect(ox + 7, oy + 6, 2, 1);
      break;
    }
    case 'glowstone': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 88);
          px(x, y, r < 0.2 ? '#9e7535' : r < 0.55 ? '#cc9f49' : r < 0.82 ? '#e3c36b' : '#f2df94');
        }
      }
      break;
    }
    case 'lantern': {
      // cutout iron lantern centered
      ctx.fillStyle = '#2d3136';
      ctx.fillRect(ox + 6, oy + 3, 4, 2);
      ctx.fillRect(ox + 5, oy + 5, 6, 2);
      ctx.fillRect(ox + 5, oy + 12, 6, 2);
      ctx.fillRect(ox + 5, oy + 7, 1, 5);
      ctx.fillRect(ox + 10, oy + 7, 1, 5);
      ctx.fillStyle = '#f0bc4d';
      ctx.fillRect(ox + 6, oy + 7, 4, 5);
      ctx.fillStyle = '#fff0b3';
      ctx.fillRect(ox + 7, oy + 8, 2, 3);
      break;
    }
    case 'torch': {
      ctx.fillStyle = '#6e4e2e';
      ctx.fillRect(ox + 7, oy + 6, 2, 10);
      ctx.fillStyle = '#c95c28';
      ctx.fillRect(ox + 6, oy + 4, 4, 2);
      ctx.fillStyle = '#f2b846';
      ctx.fillRect(ox + 7, oy + 3, 2, 3);
      ctx.fillStyle = '#fff4c4';
      ctx.fillRect(ox + 7, oy + 4, 1, 1);
      break;
    }
    case 'obsidian': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = h(x, y, 91);
          px(x, y, r < 0.25 ? '#1b1424' : r < 0.6 ? '#2a2036' : r < 0.85 ? '#3a2b4a' : '#4a3a5e');
        }
      }
      break;
    }
    case 'cinder_rock': drawStone(['#323438', '#404347', '#4e5257', '#232426'], 93); break;
    case 'crimson_stone': drawStone(['#592523', '#6e312f', '#823f3c', '#451b19'], 94); break;
    case 'end_stone': drawStone(['#c2c093', '#d4d1a3', '#e0deb4', '#a8a67c'], 95); break;
    case 'void_brick': {
      fillAll('#6b4d70');
      for (let row = 0; row < 4; row++) {
        for (let x = 0; x < 16; x++) {
          if ((x + (row % 2) * 4) % 8 === 0) continue;
          ctx.fillStyle = '#99739e';
          ctx.fillRect(ox + x, oy + row * 4, 1, 3);
        }
      }
      break;
    }
    case 'spark_lamp': {
      fillAll('#3d2c20');
      ctx.fillStyle = '#9e5d2a';
      ctx.fillRect(ox + 2, oy + 2, 12, 12);
      ctx.fillStyle = '#d98f3b';
      ctx.fillRect(ox + 4, oy + 4, 8, 8);
      ctx.fillStyle = '#f2c86b';
      ctx.fillRect(ox + 6, oy + 6, 4, 4);
      break;
    }
    case 'piston_top': {
      drawPlanks(pal.oakPlank, 8);
      ctx.fillStyle = '#5c4226';
      ctx.fillRect(ox + 4, oy + 4, 8, 8);
      ctx.fillStyle = pal.stone[1];
      ctx.fillRect(ox + 6, oy + 6, 4, 4);
      break;
    }
    case 'piston_side': {
      drawStone(pal.stone, 11);
      ctx.fillStyle = pal.oakPlank[1];
      ctx.fillRect(ox, oy, 16, 4);
      ctx.fillStyle = pal.stone[3];
      ctx.fillRect(ox, oy + 4, 16, 2);
      break;
    }
    case 'cactus_top': {
      fillAll('#457332');
      ctx.fillStyle = '#588c42';
      ctx.fillRect(ox + 2, oy + 2, 12, 12);
      ctx.fillStyle = '#335724';
      ctx.fillRect(ox + 5, oy + 5, 6, 6);
      break;
    }
    case 'cactus_side': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const stripe = x % 4 === 0 ? '#325723' : x % 4 === 2 ? '#598c41' : '#467332';
          px(x, y, stripe);
          if ((x % 4 === 0) && (y % 5 === 2)) px(x, y, '#c7c2a3'); // spine
        }
      }
      break;
    }
    case 'tall_grass': {
      const blades = [3, 5, 7, 10, 12, 14];
      for (const bx of blades) {
        const bh = 6 + Math.floor(h(bx, 1, 77) * 6);
        for (let y = 15; y > 15 - bh; y--) {
          px(bx + (y < 9 ? (bx % 2 === 0 ? 1 : -1) : 0), y, y < 10 ? pal.grass[2] : pal.grass[0]);
        }
      }
      break;
    }
    case 'flower_red': {
      ctx.fillStyle = pal.grass[0];
      ctx.fillRect(ox + 7, oy + 9, 2, 7);
      ctx.fillRect(ox + 5, oy + 11, 2, 2);
      ctx.fillStyle = '#b5342d';
      ctx.fillRect(ox + 6, oy + 5, 4, 4);
      ctx.fillStyle = '#d44b42';
      ctx.fillRect(ox + 5, oy + 6, 6, 2);
      ctx.fillStyle = '#2d221f';
      ctx.fillRect(ox + 7, oy + 6, 2, 2);
      break;
    }
    case 'flower_gold': {
      ctx.fillStyle = pal.grass[0];
      ctx.fillRect(ox + 7, oy + 9, 2, 7);
      ctx.fillRect(ox + 9, oy + 12, 2, 2);
      ctx.fillStyle = '#cf9e2d';
      ctx.fillRect(ox + 6, oy + 5, 4, 4);
      ctx.fillStyle = '#e8c44d';
      ctx.fillRect(ox + 7, oy + 6, 2, 2);
      break;
    }
    case 'farmland': {
      for (let y = 0; y < 16; y++) {
        const furrow = y % 4 === 0 ? '#422a18' : y % 4 === 1 ? '#5c3c24' : '#4d321d';
        for (let x = 0; x < 16; x++) {
          px(x, y, h(x, y, 81) > 0.85 ? '#3b2414' : furrow);
        }
      }
      break;
    }
    case 'wheat_crop': {
      for (const bx of [2, 5, 8, 11, 13]) {
        ctx.fillStyle = '#998233';
        ctx.fillRect(ox + bx, oy + 7, 1, 9);
        ctx.fillStyle = '#ccb047';
        ctx.fillRect(ox + bx, oy + 3, 2, 5);
        ctx.fillStyle = '#e0c965';
        ctx.fillRect(ox + bx, oy + 3, 1, 2);
      }
      break;
    }
    case 'iron_block':
    case 'gold_block':
    case 'diamond_block': {
      const cols: Record<string, [string, string, string]> = {
        iron_block: ['#9fa6ab', '#c4c9cc', '#dde2e6'],
        gold_block: ['#a88024', '#d9b13d', '#f0cf65'],
        diamond_block: ['#308f99', '#55bcc4', '#8fe3ea'],
      };
      const [dark, mid, light] = cols[name];
      fillAll(mid);
      ctx.fillStyle = light;
      ctx.fillRect(ox, oy, 16, 2); ctx.fillRect(ox, oy, 2, 16);
      ctx.fillStyle = dark;
      ctx.fillRect(ox, oy + 14, 16, 2); ctx.fillRect(ox + 14, oy, 2, 16);
      ctx.fillStyle = light;
      ctx.fillRect(ox + 4, oy + 4, 3, 1);
      break;
    }
    case 'clay':
      drawStone(['#7f8791', '#9098a3', '#a0a8b3', '#707780'], 102);
      break;
    case 'mossy_cobble': {
      drawTile(ctx, 'cobblestone', ox, oy, pal);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (h(x, y, 108) > 0.72) px(x, y, pal.grass[0]);
        }
      }
      break;
    }
    case 'wool_crimson':
    case 'wool_obsidian':
    case 'wool_royal':
    case 'wool_emerald': {
      const baseMap: Record<string, string> = {
        wool_crimson: '#9c3633',
        wool_obsidian: '#25222c',
        wool_royal: '#34548f',
        wool_emerald: '#326e53',
      };
      const base = baseMap[name];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const weave = (x + y) % 2 === 0 ? 7 : -7;
          px(x, y, shiftHex(base, weave + (h(x, y, 111) > 0.8 ? -6 : 0)));
        }
      }
      break;
    }

    case 'moss_block': {
      drawDirt(121);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const r = h(x, y, 122);
        if (r > 0.24) px(x, y, r > 0.78 ? '#527d36' : r > 0.5 ? '#638f42' : '#729e4d');
        if (r > 0.94) px(x, y, '#a0b56b');
      }
      break;
    }
    case 'podzol': {
      drawDirt(123);
      for (let y = 0; y < 5; y++) for (let x = 0; x < 16; x++) {
        const r = h(x, y, 124);
        px(x, y, r > 0.72 ? '#38291f' : r > 0.36 ? '#59402c' : '#76513a');
      }
      break;
    }
    case 'coarse_dirt': {
      drawDirt(125);
      for (let i = 0; i < 24; i++) {
        const x = Math.floor(h(i, 1, 126) * 16), y = Math.floor(h(i, 2, 127) * 16);
        px(x, y, i % 3 === 0 ? '#b08a5e' : '#59402d');
      }
      break;
    }
    case 'mycelium': {
      drawDirt(128);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) px(x, y, h(x, y, 129) > 0.5 ? '#8a7186' : '#a18aa0');
      break;
    }
    case 'packed_ice':
    case 'blue_ice': {
      const blue = name === 'blue_ice';
      fillAll(blue ? '#477eaa' : '#91b8d0');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const r = h(x, y, blue ? 131 : 130);
        if (r > 0.82) px(x, y, blue ? '#a0d5ed' : '#d1e9f2');
        else if (r < 0.12) px(x, y, blue ? '#315d88' : '#709bb8');
      }
      break;
    }
    case 'netherrack': drawStone(['#632b2b', '#873c3a', '#a54c45', '#4a2024'], 132); break;
    case 'soul_sand': {
      fillAll('#59463d');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const r = h(x, y, 133);
        if (r > 0.76) px(x, y, '#806653');
        else if (r < 0.2) px(x, y, '#392f2b');
      }
      for (const [x, y] of [[3,4],[4,4],[5,5],[10,9],[11,9],[12,10]]) px(x, y, '#302a28');
      break;
    }
    case 'soul_soil': drawDirt(134); for (let y=0;y<16;y++) for(let x=0;x<16;x++) if(h(x,y,135)>0.65) px(x,y,'#3b302c'); break;
    case 'magma_block': {
      fillAll('#382b2b');
      for (let y=0;y<16;y++) for(let x=0;x<16;x++) {
        if ((x+y)%5===0 || h(x,y,136)>0.87) px(x,y,'#a3442c');
        if ((x+y)%7===0) px(x,y,'#e18a35');
      }
      break;
    }
    case 'quartz_block': {
      fillAll('#e5e0d6');
      for(let y=0;y<16;y++) for(let x=0;x<16;x++) {
        if(y===0||x===0) px(x,y,'#f6f1e8');
        else if(y===15||x===15) px(x,y,'#c8c1b6');
        else if(h(x,y,137)>0.92) px(x,y,'#d5cfc4');
      }
      break;
    }
    case 'prismarine': {
      drawStone(['#426e67','#548a80','#70a69a','#31564f'],138);
      for(let y=0;y<16;y++) for(let x=0;x<16;x++) if(h(x,y,139)>0.91) px(x,y,'#a0c2a0');
      break;
    }
    case 'terracotta': drawStone(['#8a4937','#a85c45','#bd7458','#71382e'],140); break;
    case 'pumpkin': {
      fillAll('#bd7028');
      for(let x=2;x<16;x+=4) { ctx.fillStyle='#87451f'; ctx.fillRect(ox+x,oy+2,1,12); }
      ctx.fillStyle='#52723a'; ctx.fillRect(ox+7,oy,3,3);
      ctx.fillStyle='#d98b36'; ctx.fillRect(ox+3,oy+3,2,9);
      break;
    }
    case 'melon': {
      fillAll('#477b37');
      for(let x=1;x<16;x+=4) { ctx.fillStyle='#a2b65a'; ctx.fillRect(ox+x,oy,1,16); }
      for(let y=3;y<16;y+=6) { ctx.fillStyle='#315d2e'; ctx.fillRect(ox+2,oy+y,12,1); }
      break;
    }
    case 'hay_block': {
      fillAll('#c5a74b');
      for(let y=1;y<16;y+=4) { ctx.fillStyle='#8c7837'; ctx.fillRect(ox,oy+y,16,1); }
      for(let x=2;x<16;x+=5) { ctx.fillStyle='#e0c66b'; ctx.fillRect(ox+x,oy+2,1,2); }
      break;
    }
    case 'netherrack_bricks': {
      fillAll('#542c2d');
      for(let y=0;y<16;y+=5) for(let x=(y%10===0?0:4);x<16;x+=8) {
        ctx.fillStyle='#9a514b'; ctx.fillRect(ox+x,oy+y,7,4);
        ctx.fillStyle='#713638'; ctx.fillRect(ox+x,oy+y+3,7,1);
      }
      break;
    }
    case 'purpur_block': drawStone(['#785d82','#96789d','#b08db4','#604b6b'],141); break;
    case 'red_sand': {
      fillAll('#bd7046');
      for(let y=0;y<16;y++) for(let x=0;x<16;x++) {
        const r=h(x,y,142);
        if(r>0.76) px(x,y,'#d68a59');
        else if(r<0.18) px(x,y,'#985337');
      }
      break;
    }
    case 'ancient_debris': {
      drawStone(['#493a35','#655047','#806253','#352a28'], 151);
      for(let y=0;y<16;y++) for(let x=0;x<16;x++) if(h(x,y,152)>0.82) px(x,y,'#b07845');
      break;
    }
    case 'smithing_table_top': {
      drawPlanks(['#8b623c','#a4774b','#67472e'], 149);
      ctx.fillStyle='#3b3d3e'; ctx.fillRect(ox+2,oy+2,12,12);
      ctx.fillStyle='#c0a16a'; ctx.fillRect(ox+4,oy+4,8,8);
      ctx.fillStyle='#59636a'; ctx.fillRect(ox+6,oy+6,4,4);
      break;
    }
    case 'smithing_table_side': {
      drawPlanks(['#765235','#956943','#543a27'], 150);
      ctx.fillStyle='#45494b'; ctx.fillRect(ox,oy+3,16,2);
      ctx.fillStyle='#bd9b62'; ctx.fillRect(ox+3,oy+7,10,5);
      break;
    }

    case 'andesite': drawStone(['#777b7e','#898e91','#a0a4a5','#666a6d'], 161); break;
    case 'diorite': { fillAll('#bdbdb8'); for(let y=0;y<16;y++) for(let x=0;x<16;x++){const r=h(x,y,162);if(r>0.78)px(x,y,'#777b7c');else if(r<0.22)px(x,y,'#e0ded7');else if(r<0.34)px(x,y,'#a3a4a1');} break; }
    case 'polished_granite': drawStone(['#805b4c','#a47765','#bd907b','#68483d'],163); break;
    case 'polished_diorite': drawStone(['#9b9c98','#c4c4bd','#e0ded7','#777a79'],164); break;
    case 'polished_andesite': drawStone(['#74797c','#969b9d','#b2b6b6','#5d6265'],165); break;
    case 'calcite': drawStone(['#d1cec5','#e5e1d7','#f0ede4','#b9b7b0'],166); break;
    case 'tuff': drawStone(['#666d67','#858c82','#9da294','#4d554f'],167); break;
    case 'dripstone_block': { drawStone(['#815b48','#a77a60','#bd9274','#644637'],168); for(let x=2;x<15;x+=5){px(x,3,'#d0a17b');px(x+1,4,'#6c4939');px(x,12,'#6c4939');} break; }
    case 'amethyst_block': { fillAll('#553b79'); for(let y=0;y<16;y++)for(let x=0;x<16;x++)if(h(x,y,169)>0.66)px(x,y,'#815db0'); [[3,3],[4,3],[4,4],[10,2],[11,2],[11,3],[7,9],[8,9],[8,10],[12,13],[13,13]].forEach(([x,y])=>px(x,y,'#d8b5f4')); break; }
    case 'copper_block': drawStone(['#8b4f35','#b76d49','#d18a61','#633b2c'],170); break;
    case 'raw_iron_block': drawOre('#b58b70','#d1ad91','#80614e',171); break;
    case 'raw_copper_block': drawOre('#b96845','#d28a61','#7f4937',172); break;
    case 'raw_gold_block': drawOre('#c29a36','#e2c35b','#86651f',173); break;
    case 'mossy_stone_bricks': { fillAll('#626a58'); for(let row=0;row<4;row++)for(let x=0;x<16;x++)for(let y=row*4;y<row*4+3;y++){const seam=y===row*4+2||((x+(row%2)*4)%8===0);px(x,y,seam?'#42483f':h(x,y,174)>0.82?'#718b4d':h(x,y,175)>0.55?'#858b79':'#777e70');} for(let x=1;x<15;x+=4)px(x,2,'#8ea65a'); break; }
    case 'cracked_stone_bricks': { fillAll('#55595b'); for(let row=0;row<4;row++)for(let x=0;x<16;x++)for(let y=row*4;y<row*4+3;y++)px(x,y,(y===row*4+2||(x+(row%2)*4)%8===0)?'#424649':h(x,y,176)>0.55?'#85898a':'#73787a'); [[3,2],[4,3],[5,4],[10,9],[9,10],[8,11]].forEach(([x,y])=>px(x,y,'#34383a')); break; }
    case 'chiseled_stone_bricks': { fillAll('#62676a'); for(let y=0;y<16;y++)for(let x=0;x<16;x++){const edge=Math.min(x,y,15-x,15-y);px(x,y,edge===0||edge===5||edge===10?'#454a4d':edge===1||edge===6||edge===11?'#a0a3a2':'#777c7e');} break; }
    case 'blackstone': drawStone(['#25272b','#393b40','#4b4d52','#191b1f'],177); break;
    case 'polished_blackstone': drawStone(['#303238','#44474d','#5a5d63','#222429'],178); break;
    case 'basalt': { for(let y=0;y<16;y++)for(let x=0;x<16;x++){const band=Math.floor((x+Math.sin(y*0.5)*1.5)/4);px(x,y,band%3===0?'#34383b':band%3===1?'#555a5d':'#44494c');} for(let y=1;y<16;y+=5)for(let x=0;x<16;x++)if(h(x,y,179)>0.55)px(x,y,'#686d70'); break; }
    case 'crying_obsidian': { fillAll('#201b35'); for(let y=0;y<16;y++)for(let x=0;x<16;x++)if(h(x,y,180)>0.7)px(x,y,'#393052'); [[3,3],[4,3],[4,4],[11,2],[12,2],[12,3],[7,9],[8,9],[8,10],[2,13],[3,13]].forEach(([x,y])=>px(x,y,'#8c62c9')); [[4,5],[12,4],[8,11],[3,14]].forEach(([x,y])=>px(x,y,'#c29af0')); break; }
    case 'tnt_top': { fillAll('#b9b5a8'); ctx.fillStyle='#ded9c9'; ctx.fillRect(ox+2,oy+2,12,12); ctx.fillStyle='#b33b32'; ctx.fillRect(ox+4,oy+5,8,6); ctx.fillStyle='#f1e8d0'; ctx.fillRect(ox+5,oy+6,6,3); break; }
    case 'tnt_bottom': { fillAll('#6d5540'); for(let x=1;x<16;x+=4){px(x,2,'#8d7154');px(x,13,'#4c3a2d');} break; }
    case 'tnt_side': { fillAll('#b6b1a4'); for(let y=0;y<16;y++)for(let x=0;x<16;x++)if(y<3||y>12)px(x,y,'#78604a'); ctx.fillStyle='#b83c32'; ctx.fillRect(ox+1,oy+5,14,6); ctx.fillStyle='#f2e8d2'; ctx.font='bold 5px monospace'; ctx.textAlign='center'; ctx.fillText('TNT',ox+8,oy+10); break; }
    case 'fire': { fillAll('rgba(0,0,0,0)'); for(let y=3;y<16;y++){const w=Math.max(1,Math.floor((y-2)*0.55));for(let x=8-w;x<=8+w;x++){if(x>=0&&x<16)px(x,y,y<8?'#fff0a0':y<12?'#ff9b28':'#d94b18');}} [[7,7],[8,5],[9,8],[6,11],[10,12]].forEach(([x,y])=>px(x,y,'#fff4c4')); break; }
    case 'tnt_top': { fillAll('#b9b5a8'); ctx.fillStyle='#ded9c9'; ctx.fillRect(ox+2,oy+2,12,12); ctx.fillStyle='#b33b32'; ctx.fillRect(ox+4,oy+5,8,6); ctx.fillStyle='#f1e8d0'; ctx.fillRect(ox+5,oy+6,6,3); break; }
    case 'tnt_bottom': { fillAll('#6d5540'); for(let x=1;x<16;x+=4){px(x,2,'#8d7154');px(x,13,'#4c3a2d');} break; }
    case 'tnt_side': { fillAll('#b6b1a4'); for(let y=0;y<16;y++)for(let x=0;x<16;x++)if(y<3||y>12)px(x,y,'#78604a'); ctx.fillStyle='#b83c32'; ctx.fillRect(ox+1,oy+5,14,6); ctx.fillStyle='#f2e8d2'; ctx.font='bold 5px monospace'; ctx.textAlign='center'; ctx.fillText('TNT',ox+8,oy+10); break; }
    case 'fire': { fillAll('rgba(0,0,0,0)'); for(let y=3;y<16;y++){const w=Math.max(1,Math.floor((y-2)*0.55));for(let x=8-w;x<=8+w;x++){if(x>=0&&x<16)px(x,y,y<8?'#fff0a0':y<12?'#ff9b28':'#d94b18');}} [[7,7],[8,5],[9,8],[6,11],[10,12]].forEach(([x,y])=>px(x,y,'#fff4c4')); break; }
    case 'budding_amethyst': { fillAll('#554078'); for(let y=0;y<16;y++)for(let x=0;x<16;x++)if(h(x,y,181)>0.68)px(x,y,'#8765ad'); [[3,4],[4,4],[4,5],[10,9],[11,9],[11,10]].forEach(([x,y])=>px(x,y,'#c69be8')); break; }
    case 'amethyst_cluster': { fillAll('rgba(0,0,0,0)'); [[7,2],[8,2],[6,4],[7,4],[8,4],[9,4],[6,5],[7,5],[8,5],[9,5],[7,6],[8,6],[7,7],[8,7],[7,8],[8,8],[7,9],[8,9],[7,10],[8,10],[7,11],[8,11],[7,12],[8,12]].forEach(([x,y])=>px(x,y,'#a879d5')); [[7,4],[8,5],[7,7],[8,9],[7,11]].forEach(([x,y])=>px(x,y,'#e3c5ff')); break; }
    case 'pale_oak_log': {
      fillAll('#c8bea9');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const grain = (x + Math.floor(Math.sin(y * 0.42) * 1.2) + 16) % 7;
        const noise = h(x, y, 211);
        px(x, y, grain === 0 ? '#8f8678' : grain === 1 ? '#d9d1bf' : noise > 0.86 ? '#a79d8b' : noise < 0.10 ? '#e5ddca' : '#c8bea9');
      }
      [[4,5],[5,5],[5,6],[10,11],[11,11],[10,12]].forEach(([x,y]) => px(x,y,'#a39987'));
      break;
    }
    case 'pale_oak_planks': {
      fillAll('#c5b99f');
      for (let row = 0; row < 4; row++) {
        const top = row * 4;
        const shift = row % 2 ? 3 : 0;
        for (let x = 0; x < 16; x++) for (let y = top; y < top + 4; y++) {
          const grain = h(x, y, 212);
          px(x, y, y === top || y === top + 3 ? '#8d826f' : grain > 0.9 ? '#e1d8c4' : grain < 0.12 ? '#aa9f8b' : '#cfc4ad');
        }
        for (let x = 2 + shift; x < 15; x += 8) px(x, top + 2, '#9f947f');
      }
      break;
    }
    case 'pale_oak_leaves': {
      fillAll('rgba(0,0,0,0)');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const edge = Math.abs(x - 7.5) + Math.abs(y - 7.5) * 0.75;
        const noise = h(x, y, 213);
        if (edge < 10.4 && noise > 0.14) px(x, y, noise > 0.78 ? '#e1dfc9' : noise > 0.46 ? '#c3c7b1' : '#9da995');
      }
      [[3,4],[4,3],[11,5],[9,10],[5,12],[12,11]].forEach(([x,y]) => px(x,y,'#e9e4d3'));
      break;
    }
    case 'pale_moss_block': {
      fillAll('#777e69');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const noise = h(x, y, 214);
        px(x, y, noise > 0.78 ? '#a4a78d' : noise > 0.53 ? '#929a7d' : noise < 0.12 ? '#59634f' : '#7d866e');
      }
      [[2,3],[3,3],[4,4],[10,2],[11,3],[12,3],[6,10],[7,11],[8,11],[13,13]].forEach(([x,y]) => px(x,y,'#b4b698'));
      break;
    }
    case 'cherry_leaves': {
      fillAll('rgba(0,0,0,0)');
      for (let y = 1; y < 16; y++) for (let x = 0; x < 16; x++) {
        const noise = h(x, y, 215);
        const edge = Math.abs(x - 7.5) + Math.abs(y - 8) * 0.72;
        if (edge < 10.8 && noise > 0.20) px(x, y, noise > 0.8 ? '#f6d7df' : noise > 0.52 ? '#eab7c5' : '#d88fa5');
      }
      [[2,5],[3,4],[4,4],[10,3],[11,4],[12,5],[6,9],[7,8],[8,9],[9,12],[4,13]].forEach(([x,y]) => px(x,y,'#f7e4e4'));
      break;
    }
    case 'mangrove_leaves': {
      fillAll('rgba(0,0,0,0)');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const noise = h(x, y, 216);
        const edge = Math.abs(x - 7.5) + Math.abs(y - 7.5) * 0.82;
        if (edge < 10.7 && noise > 0.18) px(x, y, noise > 0.78 ? '#8db45b' : noise > 0.48 ? '#5f8a3d' : '#3c652f');
      }
      [[3,4],[4,4],[10,3],[11,4],[7,9],[8,10],[12,11]].forEach(([x,y]) => px(x,y,'#a5c96b'));
      break;
    }
    case 'open_eyeblossom': {
      fillAll('rgba(0,0,0,0)');
      for (let y = 8; y < 16; y++) { px(7,y,'#486b3b'); px(8,y,'#6d8b4c'); }
      [[5,5],[6,4],[7,3],[8,3],[9,4],[10,5],[11,6],[4,6],[5,7],[6,7],[7,6],[8,6],[9,7],[10,7],[11,8],[6,9],[7,10],[8,10],[9,9]].forEach(([x,y]) => px(x,y,'#b5a0b8'));
      [[6,5],[7,4],[8,4],[9,5],[5,6],[10,6],[7,7],[8,7]].forEach(([x,y]) => px(x,y,'#e0cedd'));
      [[7,6],[8,6]].forEach(([x,y]) => px(x,y,'#57506b'));
      break;
    }
    case 'closed_eyeblossom': {
      fillAll('rgba(0,0,0,0)');
      for (let y = 7; y < 16; y++) { px(7,y,'#496e3a'); px(8,y,'#76934b'); }
      [[6,3],[7,2],[8,2],[9,3],[10,4],[10,6],[9,8],[8,9],[7,9],[6,8],[5,6],[5,4]].forEach(([x,y]) => px(x,y,'#b7a0b7'));
      [[7,3],[8,3],[9,4],[9,6],[8,7],[7,7],[6,6],[6,4]].forEach(([x,y]) => px(x,y,'#e1cddd'));
      px(8,5,'#63576f');
      break;
    }
    case 'creaking_heart': {
      fillAll('#5a4437');
      for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
        const edge = Math.min(x, y, 15 - x, 15 - y);
        const ring = (x + y) % 4;
        px(x, y, edge < 2 ? '#342c2a' : ring === 0 ? '#936249' : ring === 1 ? '#b47a50' : '#75503d');
      }
      [[5,5],[6,4],[7,4],[8,4],[9,5],[10,6],[10,7],[10,8],[9,9],[8,10],[7,10],[6,10],[5,9],[4,8],[4,7],[4,6]].forEach(([x,y]) => px(x,y,'#e08a3d'));
      [[6,6],[7,5],[8,5],[9,6],[9,7],[8,8],[7,8],[6,7]].forEach(([x,y]) => px(x,y,'#ffbd65'));
      [[7,6],[8,6],[7,7],[8,7]].forEach(([x,y]) => px(x,y,'#4b292c'));
      break;
    }
    case 'red_sand': {
      fillAll('#b9693e');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const grain = h(x, y, 217);
        px(x, y, grain > 0.82 ? '#d58a5a' : grain < 0.12 ? '#8e4f35' : y % 5 === 0 ? '#9e5838' : '#bd7447');
      }
      for (let y of [3,8,13]) for (let x = 1; x < 15; x += 5) px(x, y, '#e0a071');
      break;
    }
    case 'pointed_dripstone': {
      fillAll('#90694e');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const grain = h(x, y, 218);
        px(x, y, grain > 0.82 ? '#c09670' : grain < 0.18 ? '#6c4c3a' : '#9f7758');
      }
      for (let y = 2; y < 15; y += 4) for (let x = 0; x < 16; x++) if ((x + y) % 5 === 0) px(x, y, '#c9a17c');
      break;
    }
    case 'hanging_roots': {
      fillAll('rgba(0,0,0,0)');
      for (let x of [3,6,9,12]) for (let y = 0; y < 16; y++) {
        if (y > 2 + (x % 3) && h(x, y, 219) > 0.16) px(x, y, y % 4 === 0 ? '#9a7047' : '#755237');
      }
      break;
    }
    case 'sugar_cane': {
      fillAll('rgba(0,0,0,0)');
      for (let x of [5, 6, 7, 8, 9, 10]) {
        px(x, 0, '#b6cf72'); px(x, 1, '#80ad45'); px(x, 2, '#5e913b');
        for (let y = 3; y < 16; y++) px(x, y, (x === 5 || x === 10) ? '#4d7e35' : '#79a94a');
      }
      for (let y of [5, 10]) { for (let x = 5; x <= 10; x++) px(x, y, '#a6c85f'); }
      break;
    }
    default: {
      // Material-aware fallback: related blocks share the correct Minecraft-like
      // material palette and pixel structure instead of arbitrary per-name hues.
      const itemKey = name.startsWith('item_') ? name.slice(5) : name;
      const item = name.startsWith('item_') ? ITEMS.find((entry) => entry.key === itemKey) : undefined;
      let seed = 0;
      for (let i = 0; i < itemKey.length; i++) seed = (seed * 31 + itemKey.charCodeAt(i)) | 0;
      const cropMatch = !name.startsWith('item_') ? /^(wheat_crop|carrots|potatoes|beetroots)(?:_stage_(\d))?$/.exec(name) : null;
      if (cropMatch) {
        const stage = Number(cropMatch[2] ?? 0);
        const crop = cropMatch[1];
        fillAll('rgba(0,0,0,0)');
        const leaf = crop === 'wheat_crop' ? '#8d9d42' : crop === 'beetroots' ? '#4c873d' : '#4b8b36';
        const light = crop === 'wheat_crop' ? '#c6b65b' : '#80ad4b';
        const stemTop = 15 - stage * 2;
        for (let y = stemTop; y < 16; y++) { px(7,y,leaf); px(8,y,light); }
        const leafRows = Math.max(1, stage + 1);
        for (let row = 0; row < leafRows; row++) {
          const y = Math.max(3, 13 - row * 2);
          for (let x = 4 - Math.min(2,row); x <= 6; x++) px(x,y + (6-x > 2 ? 1 : 0), row % 2 ? leaf : light);
          for (let x = 9; x <= 12 + Math.min(2,row); x++) px(x,y + (x-9 > 2 ? 1 : 0), row % 2 ? light : leaf);
        }
        if (crop === 'wheat_crop') {
          for (let x = 6; x <= 9; x++) for (let y = Math.max(1, 6-stage); y <= 8; y++) if ((x+y)%2===0) px(x,y,'#d8bd62');
          if (stage === 4) { px(5,3,'#e3cb72'); px(10,2,'#e3cb72'); px(7,1,'#c7a84f'); }
        } else if (crop === 'carrots' && stage >= 2) {
          for (const [x,y] of [[6,11],[10,12],[8,13]]) { px(x,y,'#dc7b2d'); px(x,y+1,'#b95d25'); }
        } else if (crop === 'potatoes' && stage >= 2) {
          for (const [x,y] of [[6,12],[10,11],[8,14]]) { px(x,y,'#b79a62'); px(x+1,y,'#8f7449'); }
        } else if (crop === 'beetroots' && stage >= 2) {
          for (const [x,y] of [[6,12],[10,13]]) { px(x,y,'#a9434b'); px(x+1,y,'#7f3039'); }
        }
        break;
      }
      const has = (...parts: string[]) => parts.some((part) => itemKey.includes(part));
      let palette: [string, string, string, string] = ['#777b7d', '#898d8f', '#a1a4a4', '#565b5e'];
      let style: 'stone' | 'soil' | 'wood' | 'brick' | 'ore' | 'crystal' | 'plant' | 'metal' = 'stone';

      if (has('tuff')) { palette = ['#696d68', '#858981', '#a0a294', '#4e534f']; style = 'stone'; }
      else if (has('calcite')) { palette = ['#c8c4b7', '#e0dccf', '#f0ede2', '#aaa697']; style = 'stone'; }
      else if (has('dripstone', 'pointed_dripstone')) { palette = ['#76513d', '#966d52', '#b28a6b', '#51392e']; style = 'stone'; }
      else if (has('deepslate', 'sculk')) { palette = ['#30343a', '#454a51', '#5d626a', '#20242a']; style = 'stone'; }
      else if (has('blackstone', 'basalt', 'black_')) { palette = ['#282a2d', '#3c3f43', '#55595d', '#191b1e']; style = 'stone'; }
      else if (has('sandstone', 'sand', 'terracotta', 'mud', 'clay')) { palette = ['#a88d5e', '#c3a875', '#ddc48f', '#806b4b']; style = 'soil'; }
      else if (has('dirt', 'podzol', 'mycelium', 'farmland', 'rooted')) { palette = ['#553c2c', '#76543a', '#92704d', '#3b2a20']; style = 'soil'; }
      else if (has('log', 'wood', 'planks', 'bamboo', 'bookshelf', 'barrel', 'chest', 'sign', 'shelf')) { palette = ['#60452e', '#8a6540', '#b18a5b', '#3e2c20']; style = 'wood'; }
      else if (has('brick', 'tile', 'mosaic', 'polished', 'cut_')) { palette = ['#666a6d', '#85898b', '#a2a5a4', '#4b5053']; style = 'brick'; }
      else if (has('ore', 'raw_', 'coal', 'diamond', 'emerald', 'lapis', 'redstone', 'copper', 'gold', 'iron')) { palette = ['#62676a', '#858b8e', '#a4a9aa', '#454a4d']; style = 'ore'; }
      else if (has('amethyst', 'crystal', 'prismarine', 'sea_lantern')) { palette = ['#4d7180', '#6795a4', '#91c2c9', '#34515f']; style = 'crystal'; }
      else if (has('leaves', 'sapling', 'flower', 'tulip', 'fern', 'grass', 'vine', 'moss', 'lily', 'azalea', 'petals')) { palette = ['#315c2b', '#4d8138', '#76a84b', '#244321']; style = 'plant'; }
      else if (has('copper', 'iron', 'gold', 'netherite', 'chain', 'anvil', 'lantern')) { palette = ['#55595c', '#888b87', '#b7a16e', '#34383b']; style = 'metal'; }
      else if (item) {
        const c = item.color || '#888888';
        palette = [shiftHex(c, -34), c, shiftHex(c, 34), shiftHex(c, -58)];
        style = 'crystal';
      }

      if (style === 'stone') drawStone(palette, seed || 31);
      else if (style === 'soil') drawDirt(seed || 41);
      else if (style === 'wood') drawPlanks([palette[1], palette[2], palette[3]], seed || 51);
      else if (style === 'brick') {
        fillAll(palette[3]);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const row = Math.floor(y / 4);
          const seam = y % 4 === 0 || (x + (row % 2) * 4) % 8 === 0;
          px(x, y, seam ? palette[3] : h(x, y, seed) > 0.82 ? palette[2] : palette[1]);
        }
      } else if (style === 'ore') drawOre(palette[1], palette[2], palette[0], seed || 61);
      else if (style === 'plant') {
        fillAll('rgba(0,0,0,0)');
        for (let y = 3; y < 16; y++) for (let x = 2; x < 14; x++) {
          if (h(x, y, seed) > 0.34 && Math.abs(x - 8) < 3 + (y >> 2)) px(x, y, h(x, y, seed + 1) > 0.5 ? palette[1] : palette[2]);
        }
      } else if (style === 'metal') {
        fillAll(palette[1]);
        for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
          if (x === 1 || y === 1 || x === 14 || y === 14) px(x, y, palette[3]);
          else if ((x + y) % 7 === 0) px(x, y, palette[2]);
        }
      } else {
        fillAll(palette[1]);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const r = h(x, y, seed);
          if (r > 0.78) px(x, y, palette[2]);
          else if (r < 0.16) px(x, y, palette[0]);
        }
      }
      break;
    }
  }
}

export function generateAtlas(pack: ResourcePackId): AtlasData {
  const pal = PACK_PALETTES[pack] || PACK_PALETTES.natural;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT);

  const uvMap: Record<string, [number, number, number, number]> = {};
  const tileDataUrls: Record<string, string> = {};

  // Small offscreen canvas to export crisp 16x16 UI icons for hotbar/inventory
  const iconCanvas = document.createElement('canvas');
  iconCanvas.width = TILE_SIZE;
  iconCanvas.height = TILE_SIZE;
  const iconCtx = iconCanvas.getContext('2d')!;

  TILE_NAMES.forEach((name, idx) => {
    const col = idx % ATLAS_COLS;
    const row = Math.floor(idx / ATLAS_COLS);
    const ox = col * TILE_SIZE;
    const oy = row * TILE_SIZE;
    drawTile(ctx, name, ox, oy, pal);

    // Tiny half-texel inset prevents mip bleeding / seams across adjacent atlas cells
    const padU = 0.08 / ATLAS_WIDTH;
    const padV = 0.08 / ATLAS_HEIGHT;
    const u0 = col / ATLAS_COLS + padU;
    const u1 = (col + 1) / ATLAS_COLS - padU;
    // Note: Canvas y=0 is top, Three.js UV v=1 is top
    const v1 = 1 - row / ATLAS_ROWS - padV;
    const v0 = 1 - (row + 1) / ATLAS_ROWS + padV;
    uvMap[name] = [u0, v0, u1, v1];

    iconCtx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
    iconCtx.drawImage(canvas, ox, oy, TILE_SIZE, TILE_SIZE, 0, 0, TILE_SIZE, TILE_SIZE);
    tileDataUrls[name] = iconCanvas.toDataURL();
  });

  return { canvas, uvMap, tileDataUrls };
}
