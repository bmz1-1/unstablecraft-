/** Minecraft-style night window, expressed in the world's 24,000-tick day. */
export function canSleepAtWorldTime(worldTime: number): boolean {
  const time = ((worldTime % 24000) + 24000) % 24000;
  return time >= 12542 && time < 23460;
}

/** Nearby hostile entities prevent sleeping. */
export function hasNearbyHostile(
  player: { x: number; y: number; z: number },
  hostiles: readonly { x: number; y: number; z: number; behavior: string; hp: number }[],
  radius = 8
): boolean {
  const maxDistance = Math.max(0, radius);
  return hostiles.some((entity) =>
    entity.behavior === 'hostile' &&
    entity.hp > 0 &&
    Math.hypot(entity.x - player.x, entity.y - player.y, entity.z - player.z) <= maxDistance
  );
}
