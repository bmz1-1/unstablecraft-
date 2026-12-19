import { BiomeId } from './worldgen';
import { EntityKind } from './types';

export interface PassiveWildlifeProfile {
  kind: EntityKind;
  name: string;
  color: string;
  accentColor: string;
  maxHp: number;
}

const PROFILES: Record<'cow' | 'sheep' | 'pig' | 'chicken', PassiveWildlifeProfile> = {
  cow: { kind: 'cow', name: 'Wild Cow', color: '#5c4232', accentColor: '#e3ded7', maxHp: 10 },
  sheep: { kind: 'sheep', name: 'Wild Sheep', color: '#e6e3dc', accentColor: '#c9c1b4', maxHp: 8 },
  pig: { kind: 'pig', name: 'Wild Pig', color: '#d49597', accentColor: '#c47c80', maxHp: 10 },
  chicken: { kind: 'chicken', name: 'Wild Chicken', color: '#eee9d9', accentColor: '#cda34b', maxHp: 4 },
};

type PassiveAnimalKind = keyof typeof PROFILES;

const SPAWN_TABLES: Partial<Record<BiomeId, readonly [PassiveAnimalKind, number][]>> = {
  plains: [['cow', 0.35], ['sheep', 0.30], ['pig', 0.18], ['chicken', 0.17]],
  forest: [['cow', 0.32], ['sheep', 0.32], ['pig', 0.18], ['chicken', 0.18]],
  dark_forest: [['cow', 0.25], ['sheep', 0.35], ['pig', 0.20], ['chicken', 0.20]],
  cherry_grove: [['cow', 0.30], ['sheep', 0.40], ['pig', 0.15], ['chicken', 0.15]],
  meadow: [['sheep', 0.55], ['cow', 0.30], ['chicken', 0.15]],
  savanna: [['cow', 0.20], ['sheep', 0.25], ['pig', 0.15], ['chicken', 0.40]],
  jungle: [['chicken', 0.65], ['pig', 0.20], ['cow', 0.15]],
  swamp: [['pig', 0.35], ['chicken', 0.35], ['cow', 0.15], ['sheep', 0.15]],
  mangrove_swamp: [['pig', 0.35], ['chicken', 0.40], ['cow', 0.15], ['sheep', 0.10]],
  taiga: [['sheep', 0.65], ['chicken', 0.35]],
  snowy: [['sheep', 0.70], ['chicken', 0.30]],
  snowy_plains: [['sheep', 0.70], ['chicken', 0.30]],
  ice_spikes: [['sheep', 0.65], ['chicken', 0.35]],
  old_growth_pine_taiga: [['sheep', 0.70], ['chicken', 0.30]],
  old_growth_spruce_taiga: [['sheep', 0.70], ['chicken', 0.30]],
  birch_forest: [['cow', 0.32], ['sheep', 0.32], ['pig', 0.18], ['chicken', 0.18]],
  old_growth_birch_forest: [['cow', 0.35], ['sheep', 0.35], ['pig', 0.15], ['chicken', 0.15]],
  flower_forest: [['cow', 0.30], ['sheep', 0.40], ['pig', 0.10], ['chicken', 0.20]],
  sunflower_plains: [['cow', 0.40], ['sheep', 0.30], ['pig', 0.15], ['chicken', 0.15]],
  windswept_hills: [['sheep', 0.55], ['cow', 0.30], ['chicken', 0.15]],
  windswept_forest: [['cow', 0.32], ['sheep', 0.32], ['pig', 0.18], ['chicken', 0.18]],
  windswept_savanna: [['cow', 0.20], ['sheep', 0.25], ['pig', 0.15], ['chicken', 0.40]],
  mountains: [['sheep', 0.60], ['cow', 0.25], ['chicken', 0.15]],
};

const AQUATIC_BIOMES = new Set<BiomeId>([
  'ocean', 'deep_ocean', 'frozen_ocean', 'river', 'swamp', 'mangrove_swamp',
]);

export function canSpawnVillageResident(hasVillageStructures: boolean, nearbyResidents: number, populationCap = 2): boolean {
  return hasVillageStructures &&
    Number.isFinite(nearbyResidents) &&
    nearbyResidents >= 0 &&
    nearbyResidents < Math.max(0, populationCap);
}

export function canSpawnAquaticWildlife(biome: BiomeId): boolean {
  return AQUATIC_BIOMES.has(biome);
}

export function choosePassiveWildlife(biome: BiomeId, roll = Math.random()): PassiveWildlifeProfile | null {
  const table = SPAWN_TABLES[biome];
  if (!table?.length) return null;
  const value = Math.min(0.999999, Math.max(0, Number.isFinite(roll) ? roll : 0));
  let cumulative = 0;
  for (const [kind, weight] of table) {
    cumulative += weight;
    if (value < cumulative) return PROFILES[kind];
  }
  return PROFILES[table[table.length - 1][0]];
}
