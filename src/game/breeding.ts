import { EntityKind } from './types';

const BREEDING_FOODS: Partial<Record<EntityKind, readonly string[]>> = {
  cow: ['wheat'],
  sheep: ['wheat'],
  pig: ['carrot', 'potato', 'beetroot'],
  chicken: ['wheat_seeds'],
};

export function canFeedAnimalForBreeding(kind: EntityKind, itemKey: string): boolean {
  return BREEDING_FOODS[kind]?.includes(itemKey) ?? false;
}

export function canBreedTogether(first: EntityKind, second: EntityKind): boolean {
  return first === second && BREEDING_FOODS[first] !== undefined;
}
