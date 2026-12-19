export interface GrazingOutcome {
  blockKey: 'dirt';
  woolReady: boolean;
}

/** Cows and sheep graze grass blocks; sheep regain their wool after eating. */
export function getGrazingOutcome(
  animalKind: string,
  groundBlockKey: string,
  woolReady = true
): GrazingOutcome | null {
  if (animalKind !== 'cow' && animalKind !== 'sheep') return null;
  if (groundBlockKey !== 'grass_block' && groundBlockKey !== 'snow_grass') return null;
  return {
    blockKey: 'dirt',
    woolReady: animalKind === 'sheep' ? true : woolReady,
  };
}

/** Returns one to three wool items when a ready sheep is sheared. */
export function getShearingYield(woolReady: boolean, roll = Math.random()): number {
  if (!woolReady) return 0;
  const value = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0;
  return 1 + Math.floor(value * 3);
}
