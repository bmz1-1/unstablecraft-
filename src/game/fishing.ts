export interface FishingCatch {
  key: 'raw_fish' | 'string' | 'bone' | 'name_tag' | 'nautilus_shell';
  count: number;
}

/** Returns a bite delay from three to eight seconds for a cast. */
export function getFishingBiteDelay(roll = Math.random()): number {
  const value = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0;
  return 3 + value * 5;
}

/**
 * Deterministic catch table for the browser game. The results are restricted
 * to fish, ordinary junk, and non-combat treasure items.
 */
export function getFishingCatch(roll = Math.random()): FishingCatch {
  const value = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0;
  if (value < 0.6) return { key: 'raw_fish', count: 1 };
  if (value < 0.78) return { key: 'string', count: value < 0.69 ? 1 : 2 };
  if (value < 0.9) return { key: 'bone', count: value < 0.85 ? 1 : 2 };
  if (value < 0.97) return { key: 'name_tag', count: 1 };
  return { key: 'nautilus_shell', count: 1 };
}
