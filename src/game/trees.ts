export interface TreeGrowthBlock {
  x: number;
  y: number;
  z: number;
  key: string;
  part: 'log' | 'leaves' | 'heart' | 'roots';
}

const TREE_FAMILIES: Record<string, { log: string; leaves: string; height: number; style: 'round' | 'conifer' | 'jungle' | 'flat' | 'mangrove' | 'pale' }> = {
  oak_sapling: { log: 'oak_log', leaves: 'oak_leaves', height: 5, style: 'round' },
  birch_sapling: { log: 'birch_log', leaves: 'birch_leaves', height: 6, style: 'round' },
  spruce_sapling: { log: 'spruce_log', leaves: 'spruce_leaves', height: 7, style: 'conifer' },
  jungle_sapling: { log: 'jungle_log', leaves: 'jungle_leaves', height: 8, style: 'jungle' },
  acacia_sapling: { log: 'acacia_log', leaves: 'acacia_leaves', height: 5, style: 'flat' },
  dark_oak_sapling: { log: 'dark_oak_log', leaves: 'dark_oak_leaves', height: 7, style: 'jungle' },
  mangrove_propagule: { log: 'mangrove_log', leaves: 'mangrove_leaves', height: 6, style: 'mangrove' },
  cherry_sapling: { log: 'cherry_log', leaves: 'cherry_leaves', height: 6, style: 'round' },
  pale_oak_sapling: { log: 'pale_oak_log', leaves: 'pale_oak_leaves', height: 7, style: 'pale' },
};

/** Build a deterministic, species-aware tree placement plan for a planted sapling. */
export function getTreeGrowthPlan(saplingKey: string, x: number, y: number, z: number): TreeGrowthBlock[] | null {
  const family = TREE_FAMILIES[saplingKey];
  if (!family) return null;

  const blocks: TreeGrowthBlock[] = [];
  const occupied = new Set<string>();
  const add = (bx: number, by: number, bz: number, key: string, part: TreeGrowthBlock['part']) => {
    if (by <= 0 || by >= 64) return;
    const index = `${bx},${by},${bz}`;
    if (occupied.has(index)) {
      if (part === 'heart') {
        const existing = blocks.find((block) => block.x === bx && block.y === by && block.z === bz);
        if (existing) { existing.key = key; existing.part = part; }
      }
      return;
    }
    occupied.add(index);
    blocks.push({ x: bx, y: by, z: bz, key, part });
  };

  for (let dy = 0; dy < family.height; dy++) add(x, y + dy, z, family.log, 'log');

  if (family.style === 'conifer') {
    for (let layer = 0; layer <= 4; layer++) {
      const radius = layer < 2 ? 2 : layer < 4 ? 1 : 0;
      const crownY = y + family.height - 3 + layer;
      for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius === 2) continue;
        add(x + dx, crownY, z + dz, family.leaves, 'leaves');
      }
    }
  } else if (family.style === 'flat') {
    const crownY = y + family.height - 1;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dz) > 3) continue;
      add(x + dx, crownY, z + dz, family.leaves, 'leaves');
      if (Math.abs(dx) + Math.abs(dz) <= 1) add(x + dx, crownY + 1, z + dz, family.leaves, 'leaves');
    }
  } else {
    const bottom = family.style === 'jungle' ? -1 : -1;
    const top = family.style === 'jungle' ? 3 : 2;
    for (let dy = bottom; dy <= top; dy++) {
      const radius = family.style === 'pale' || family.style === 'mangrove' ? (dy === 1 ? 2 : 1) : dy >= 1 ? 1 : 2;
      const crownY = y + family.height - 1 + dy;
      for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius > 1) continue;
        add(x + dx, crownY, z + dz, family.leaves, 'leaves');
      }
    }
    if (family.style === 'mangrove') {
      for (const [dx, dz] of [[-1,0],[1,0],[0,-1],[0,1]] as [number,number][]) {
        add(x + dx, y, z + dz, 'mangrove_roots', 'roots');
        add(x + dx, y + 1, z + dz, 'mangrove_roots', 'roots');
      }
    }
    if (family.style === 'pale') {
      add(x, y + Math.floor(family.height / 2), z, 'creaking_heart', 'heart');
      add(x + 1, y + family.height - 2, z, 'hanging_roots', 'roots');
    }
  }
  return blocks;
}

export const TREE_SAPLING_KEYS = Object.keys(TREE_FAMILIES);
