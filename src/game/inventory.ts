import { ITEM_BY_KEY, RECIPES, SMELT_FUELS } from './registry';

const RECIPE_BY_ID = new Map(RECIPES.map((recipe) => [recipe.id, recipe] as const));
const FURNACE_RECIPE_BY_INPUT = new Map(RECIPES.filter((recipe) => recipe.station === 'furnace').map((recipe) => [recipe.ingredients[0]?.key, recipe] as const));
const SMOKER_INPUTS = new Set([
  'raw_beef', 'raw_porkchop', 'raw_chicken', 'raw_mutton', 'potato',
]);
const BLAST_FURNACE_INPUTS = new Set([
  'raw_iron', 'raw_copper', 'raw_gold',
  'iron_ore', 'deepslate_iron_ore',
  'copper_ore', 'deepslate_copper_ore',
  'gold_ore', 'deepslate_gold_ore', 'nether_gold_ore',
  'ancient_debris',
  'copper_block', 'raw_iron_block', 'raw_copper_block', 'raw_gold_block',
]);
import { ArmorSlot, CampfireSlot, CampfireState, FurnaceState, ItemStack, PlayerState, Recipe } from './types';

export function findQuickSwapSlot(hotbar: (ItemStack | null)[], selectedSlot: number): number {
  const held = hotbar[selectedSlot];
  const heldKind = held ? ITEM_BY_KEY[held.key]?.toolKind : undefined;
  const wantedKind = heldKind === 'sword' ? 'mace' : 'sword';
  let target = hotbar.findIndex((stack, index) =>
    index !== selectedSlot && !!stack && ITEM_BY_KEY[stack.key]?.toolKind === wantedKind
  );
  if (target < 0 && heldKind !== 'sword' && heldKind !== 'mace') {
    target = hotbar.findIndex((stack, index) =>
      index !== selectedSlot && !!stack && ITEM_BY_KEY[stack.key]?.toolKind === 'mace'
    );
  }
  return target;
}

export function cloneStack(stack: ItemStack | null): ItemStack | null {
  return stack ? { ...stack } : null;
}

export function getItemMaxStack(key: string): number {
  return ITEM_BY_KEY[key]?.maxStack ?? 64;
}

export function countItemInPlayer(player: PlayerState, key: string): number {
  let total = 0;
  for (const s of player.hotbar) if (s && s.key === key) total += s.count;
  for (const s of player.inventory) if (s && s.key === key) total += s.count;
  return total;
}

export function addItemToContainer(slots: (ItemStack | null)[], item: ItemStack): number {
  let remaining = item.count;
  const maxStack = getItemMaxStack(item.key);

  // First merge into matching non-full stacks
  if (maxStack > 1) {
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      const s = slots[i];
      if (s && s.key === item.key && s.count < maxStack) {
        const space = maxStack - s.count;
        const take = Math.min(space, remaining);
        slots[i] = { ...s, count: s.count + take };
        remaining -= take;
      }
    }
  }

  // Then fill empty slots
  for (let i = 0; i < slots.length && remaining > 0; i++) {
    if (!slots[i]) {
      const take = Math.min(maxStack, remaining);
      slots[i] = {
        key: item.key,
        count: take,
        durability: item.durability ?? ITEM_BY_KEY[item.key]?.durability,
        enchantment: item.enchantment,
      };
      remaining -= take;
    }
  }

  return remaining;
}

export function addItemToPlayer(player: PlayerState, item: ItemStack): number {
  let remaining = addItemToContainer(player.hotbar, item);
  if (remaining > 0) {
    remaining = addItemToContainer(player.inventory, { ...item, count: remaining });
  }
  return remaining;
}

export function consumeItemFromPlayer(player: PlayerState, key: string, count: number): boolean {
  if (countItemInPlayer(player, key) < count) return false;
  let need = count;

  const drain = (slots: (ItemStack | null)[]) => {
    for (let i = 0; i < slots.length && need > 0; i++) {
      const s = slots[i];
      if (s && s.key === key) {
        const take = Math.min(s.count, need);
        need -= take;
        if (s.count - take <= 0) slots[i] = null;
        else slots[i] = { ...s, count: s.count - take };
      }
    }
  };

  drain(player.hotbar);
  if (need > 0) drain(player.inventory);
  return true;
}

export function canCraftRecipe(
  player: PlayerState,
  recipeId: string,
  hasTable: boolean,
  hasSmithingTable = false,
  station?: Recipe['station']
): boolean {
  const recipe = RECIPE_BY_ID.get(recipeId);
  if (!recipe || recipe.station === 'furnace') return false;
  if (recipe.station === 'crafting_table' && !hasTable) return false;
  if (recipe.station === 'smithing_table' && !hasSmithingTable) return false;
  if (
    (recipe.station === 'stonecutter' || recipe.station === 'loom' || recipe.station === 'cartography_table') &&
    station !== recipe.station
  ) return false;
  return recipe.ingredients.every((ing) => countItemInPlayer(player, ing.key) >= ing.count);
}

export function craftRecipe(
  player: PlayerState,
  recipeId: string,
  hasTable: boolean,
  hasSmithingTable = false,
  station?: Recipe['station']
): boolean {
  const recipe = RECIPE_BY_ID.get(recipeId);
  if (!recipe || !canCraftRecipe(player, recipeId, hasTable, hasSmithingTable, station)) return false;

  // Work on copies so a full inventory never consumes ingredients and loses the output.
  const workingPlayer: PlayerState = {
    ...player,
    hotbar: player.hotbar.map(cloneStack),
    inventory: player.inventory.map(cloneStack),
  };

  for (const ing of recipe.ingredients) {
    if (!consumeItemFromPlayer(workingPlayer, ing.key, ing.count)) return false;
  }

  const remaining = addItemToPlayer(workingPlayer, {
    key: recipe.result.key,
    count: recipe.result.count,
    durability: ITEM_BY_KEY[recipe.result.key]?.durability,
  });
  if (remaining > 0) return false;

  player.hotbar = workingPlayer.hotbar;
  player.inventory = workingPlayer.inventory;
  return true;
}

export function computeArmorPoints(armor: Record<ArmorSlot, ItemStack | null>): number {
  let pts = 0;
  (['helmet', 'chestplate', 'leggings', 'boots'] as ArmorSlot[]).forEach((slot) => {
    const item = armor[slot];
    if (item) pts += ITEM_BY_KEY[item.key]?.armorPoints ?? 0;
  });
  return Math.min(20, pts);
}

export function tickFurnace(furnace: FurnaceState, dt: number): FurnaceState {
  const next: FurnaceState = {
    input: cloneStack(furnace.input),
    fuel: cloneStack(furnace.fuel),
    output: cloneStack(furnace.output),
    progress: furnace.progress,
    fuelLeft: furnace.fuelLeft,
    fuelMax: furnace.fuelMax,
    station: furnace.station ?? 'furnace',
  };

  if (!next.input) {
    next.progress = 0;
    next.fuelLeft = Math.max(0, next.fuelLeft - dt);
    return next;
  }

  const recipe = FURNACE_RECIPE_BY_INPUT.get(next.input.key);
  if (!recipe) {
    next.progress = 0;
    return next;
  }

  if (next.station === 'smoker' && !SMOKER_INPUTS.has(next.input.key)) {
    next.progress = 0;
    return next;
  }
  if (next.station === 'blast_furnace' && !BLAST_FURNACE_INPUTS.has(next.input.key)) {
    next.progress = 0;
    return next;
  }

  const maxOut = getItemMaxStack(recipe.result.key);
  if (
    next.output &&
    (next.output.key !== recipe.result.key || next.output.count + recipe.result.count > maxOut)
  ) {
    return next;
  }

  // Consume only the portion of this tick for which fuel was actually burning.
  if (next.fuelLeft <= 0 && next.fuel) {
    const burn = SMELT_FUELS[next.fuel.key] ?? 0;
    if (burn > 0) {
      next.fuelLeft = burn;
      next.fuelMax = burn;
      if (next.fuel.count <= 1) next.fuel = null;
      else next.fuel = { ...next.fuel, count: next.fuel.count - 1 };
    }
  }

  const burnTime = Math.min(dt, Math.max(0, next.fuelLeft));
  if (burnTime > 0) {
    next.fuelLeft = Math.max(0, next.fuelLeft - burnTime);
    const cookDuration = (recipe.cookTime ?? 3) / (next.station === 'furnace' ? 1 : 2);
    next.progress += burnTime / Math.max(0.05, cookDuration);
    if (next.progress >= 1) {
      next.progress = 0;
      if (next.input.count <= 1) next.input = null;
      else next.input = { ...next.input, count: next.input.count - 1 };

      if (!next.output) {
        next.output = { key: recipe.result.key, count: recipe.result.count };
      } else {
        next.output = { ...next.output, count: next.output.count + recipe.result.count };
      }
    }
  } else {
    next.progress = Math.max(0, next.progress - dt * 0.35);
  }

  return next;
}

const CAMPFIRE_INPUTS = new Set(SMOKER_INPUTS);

const GRINDSTONE_REPAIRABLE = /^(wood|stone|iron|gold|diamond|netherite)_(pickaxe|shovel|hoe)$/;

export function repairAtGrindstone(first: ItemStack | null, second: ItemStack | null): ItemStack | null {
  if (!first || !second || first.key !== second.key || first.count !== 1 || second.count !== 1) return null;
  if (!GRINDSTONE_REPAIRABLE.test(first.key) && !['shears', 'fishing_rod', 'flint_and_steel'].includes(first.key)) return null;
  const definition = ITEM_BY_KEY[first.key];
  if (!definition?.durability) return null;
  const firstDurability = Math.max(0, Math.min(definition.durability, first.durability ?? definition.durability));
  const secondDurability = Math.max(0, Math.min(definition.durability, second.durability ?? definition.durability));
  const restored = Math.min(definition.durability, firstDurability + secondDurability + Math.floor(definition.durability * 0.05));
  return { key: first.key, count: 1, durability: restored };
}

export function canCookOnCampfire(itemKey: string): boolean {
  return CAMPFIRE_INPUTS.has(itemKey);
}

export function createCampfireState(): CampfireState {
  return {
    slots: Array.from({ length: 4 }, (): CampfireSlot => ({
      input: null,
      output: null,
      progress: 0,
    })),
  };
}

/** Campfires cook food in four independent slots without consuming fuel. */
export function tickCampfire(state: CampfireState, dt: number): CampfireState {
  const slots = Array.from({ length: 4 }, (_, index): CampfireSlot => {
    const source = state.slots?.[index];
    return source
      ? { input: cloneStack(source.input), output: cloneStack(source.output), progress: source.progress }
      : { input: null, output: null, progress: 0 };
  });
  const delta = Math.max(0, Number.isFinite(dt) ? dt : 0);

  for (const slot of slots) {
    if (!slot.input) {
      slot.progress = 0;
      continue;
    }
    if (!CAMPFIRE_INPUTS.has(slot.input.key)) {
      slot.progress = 0;
      continue;
    }
    const recipe = FURNACE_RECIPE_BY_INPUT.get(slot.input.key);
    if (!recipe) {
      slot.progress = 0;
      continue;
    }

    const maxOut = getItemMaxStack(recipe.result.key);
    if (slot.output &&
      (slot.output.key !== recipe.result.key || slot.output.count + recipe.result.count > maxOut)) {
      continue;
    }

    slot.progress += delta / 30;
    while (slot.progress >= 1 && slot.input) {
      slot.progress -= 1;
      if (slot.input.count <= 1) slot.input = null;
      else slot.input = { ...slot.input, count: slot.input.count - 1 };
      if (!slot.output) slot.output = { key: recipe.result.key, count: recipe.result.count };
      else slot.output = { ...slot.output, count: slot.output.count + recipe.result.count };
    }
  }

  return { slots };
}

export function sortContainer(slots: (ItemStack | null)[]): (ItemStack | null)[] {
  const merged: ItemStack[] = [];
  for (const s of slots) {
    if (!s) continue;
    const max = getItemMaxStack(s.key);
    if (max > 1) {
      let rem = s.count;
      for (const m of merged) {
        if (m.key === s.key && m.count < max && rem > 0) {
          const take = Math.min(max - m.count, rem);
          m.count += take;
          rem -= take;
        }
      }
      if (rem > 0) merged.push({ ...s, count: rem });
    } else {
      merged.push({ ...s });
    }
  }
  merged.sort((a, b) => a.key.localeCompare(b.key));
  const out: (ItemStack | null)[] = new Array(slots.length).fill(null);
  for (let i = 0; i < merged.length && i < out.length; i++) out[i] = merged[i];
  return out;
}

export function transformHeldItem(player: PlayerState, slot: number, newKey: string): boolean {
  const held = player.hotbar[slot];
  if (!held || !ITEM_BY_KEY[newKey]) return false;
  const working: PlayerState = {
    ...player,
    hotbar: player.hotbar.map(cloneStack),
    inventory: player.inventory.map(cloneStack),
  };
  const current = working.hotbar[slot]!;
  if (current.count <= 1) working.hotbar[slot] = null;
  else working.hotbar[slot] = { ...current, count: current.count - 1 };
  if (addItemToPlayer(working, { key: newKey, count: 1, durability: ITEM_BY_KEY[newKey].durability }) > 0) return false;
  player.hotbar = working.hotbar;
  player.inventory = working.inventory;
  return true;
}

export function canHarvestBlock(block: import('./types').BlockDef, held: ItemStack | null): boolean {
  if (!block.requiresToolTier) return true;
  if (!held) return false;
  const item = ITEM_BY_KEY[held.key];
  return item?.toolKind === 'pickaxe' && (item.toolTier ?? 0) >= block.requiresToolTier;
}

export function damageToolDurability(stack: ItemStack | null): ItemStack | null {
  if (!stack) return null;
  const def = ITEM_BY_KEY[stack.key];
  if (!def?.durability) return stack;
  const current = stack.durability ?? def.durability;
  if (current - 1 <= 0) return null; // breaks
  return { ...stack, durability: current - 1 };
}
