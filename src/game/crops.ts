import { ItemStack } from './types';

/**
 * Extra yields for mature crops. Immature crops keep their registry-defined
 * drop, while mature crops return the extra produce/seeds expected by players.
 * randomValue is injectable so harvest outcomes can be tested deterministically.
 */
export function getMatureCropDrops(blockKey: string, randomValue = Math.random()): ItemStack[] {
  const roll = Math.min(0.999999, Math.max(0, Number.isFinite(randomValue) ? randomValue : 0));
  const mature = /^(wheat_crop|carrots|potatoes|beetroots)_stage_4$/.exec(blockKey);
  if (!mature) return [];

  switch (mature[1]) {
    case 'wheat_crop':
      return [
        { key: 'wheat', count: 1 },
        { key: 'wheat_seeds', count: 1 + Math.floor(roll * 3) },
      ];
    case 'carrots':
      return [{ key: 'carrot', count: 2 + Math.floor(roll * 3) }];
    case 'potatoes': {
      const drops: ItemStack[] = [{ key: 'potato', count: 2 + Math.floor(roll * 4) }];
      if (roll > 0.985) drops.push({ key: 'poisonous_potato', count: 1 });
      return drops;
    }
    case 'beetroots':
      return [
        { key: 'beetroot', count: 1 },
        { key: 'beetroot_seeds', count: 1 + Math.floor(roll * 3) },
      ];
    default:
      return [];
  }
}
