import { Difficulty } from './types';

export interface StarvationTickResult {
  health: number;
  elapsed: number;
}

/** Applies one point of starvation damage every four seconds, respecting difficulty limits. */
export function tickStarvation(
  health: number,
  hunger: number,
  difficulty: Difficulty,
  deltaSeconds: number,
  elapsed = 0
): StarvationTickResult {
  if (difficulty === 'peaceful' || hunger > 0) {
    return { health, elapsed: 0 };
  }

  const healthFloor = difficulty === 'easy' ? 10 : difficulty === 'normal' ? 1 : 0;
  let remaining = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0) +
    Math.max(0, Number.isFinite(deltaSeconds) ? deltaSeconds : 0);
  let nextHealth = health;

  while (remaining >= 4 && nextHealth > healthFloor) {
    nextHealth = Math.max(healthFloor, nextHealth - 1);
    remaining -= 4;
  }

  if (nextHealth <= healthFloor) remaining = 0;
  return { health: nextHealth, elapsed: remaining };
}
