export interface CompostResult {
  nextLevel: number;
  becameReady: boolean;
}

/** Returns whether an item belongs to one of the game's safe compost groups. */
export function getCompostChance(itemKey: string): number {
  if ([
    'wheat_seeds', 'beetroot_seeds', 'pumpkin_seeds', 'melon_seeds',
    'oak_sapling', 'birch_sapling', 'spruce_sapling', 'jungle_sapling',
    'acacia_sapling', 'dark_oak_sapling', 'mangrove_propagule',
    'cherry_sapling', 'pale_oak_sapling',
    'short_grass', 'fern', 'dead_bush', 'seagrass', 'kelp',
    'vine', 'glow_lichen', 'lily_pad', 'sugar_cane',
  ].includes(itemKey)) return 0.3;

  if ([
    'dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet',
    'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip',
    'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'sunflower',
    'lilac', 'rose_bush', 'peony', 'pink_petals', 'flowering_azalea',
    'moss_block', 'moss_carpet', 'big_dripleaf', 'small_dripleaf',
    'oak_leaves', 'birch_leaves', 'spruce_leaves', 'jungle_leaves',
    'acacia_leaves', 'dark_oak_leaves', 'mangrove_leaves',
    'cherry_leaves', 'pale_oak_leaves',
  ].includes(itemKey)) return 0.5;

  if ([
    'wheat', 'bread', 'apple', 'carrot', 'potato', 'beetroot',
    'melon_slice', 'pumpkin', 'melon', 'sweet_berries', 'glow_berries',
    'dried_kelp', 'baked_potato', 'cookie', 'mushroom_stew',
    'beetroot_soup', 'rabbit_stew', 'cake', 'pumpkin_pie',
  ].includes(itemKey)) return 0.65;

  return 0;
}

/** Successful composting increases the level; the eighth level becomes ready. */
export function addCompost(level: number, itemKey: string, roll = 0): CompostResult | null {
  if (!Number.isInteger(level) || level < 0 || level > 7) return null;
  const chance = getCompostChance(itemKey);
  if (chance <= 0) return null;
  const value = Math.min(0.999999, Math.max(0, Number.isFinite(roll) ? roll : 0));
  if (value >= chance) return { nextLevel: level, becameReady: false };
  const nextLevel = level + 1;
  return { nextLevel, becameReady: nextLevel >= 8 };
}
