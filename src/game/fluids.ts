/**
 * Resolves the solid block created when water contacts lava.
 * Source lava touched by source water becomes obsidian; all other contacts
 * harden the lava into cobblestone.
 */
export function getFluidContactResult(waterIsSource: boolean, lavaIsSource: boolean): 'obsidian' | 'cobblestone' {
  return waterIsSource && lavaIsSource ? 'obsidian' : 'cobblestone';
}
