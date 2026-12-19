import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Flame, Hammer, Package, Shield, Sparkles, X } from 'lucide-react';
import {
  addItemToPlayer,
  canCraftRecipe,
  consumeItemFromPlayer,
  countItemInPlayer,
  craftRecipe,
  sortContainer,
  canCookOnCampfire,
  repairAtGrindstone,
} from '../game/inventory';
import { ITEMS, ITEM_BY_KEY, RECIPES, VILLAGER_TRADES } from '../game/registry';
import { ArmorSlot, CampfireState, FurnaceState, ItemStack, PlayerState, Recipe } from '../game/types';
import { ItemIcon } from './ItemIcon';

export type StationMode = 'inventory' | 'crafting_table' | 'furnace' | 'smoker' | 'blast_furnace' | 'campfire' | 'stonecutter' | 'loom' | 'cartography_table' | 'grindstone' | 'chest' | 'anvil' | 'smithing_table' | 'trade';

interface InventoryModalProps {
  mode: StationMode;
  player: PlayerState;
  isCreative: boolean;
  tileUrls: Record<string, string>;
  furnace?: FurnaceState | null;
  campfire?: CampfireState | null;
  chestSlots?: (ItemStack | null)[] | null;
  onUpdatePlayer: () => void;
  onUpdateFurnace?: (next: FurnaceState) => void;
  onUpdateCampfire?: (next: CampfireState) => void;
  onUpdateChest?: (next: (ItemStack | null)[]) => void;
  onClose: () => void;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  mode,
  player,
  isCreative,
  tileUrls,
  furnace,
  campfire,
  chestSlots,
  onUpdatePlayer,
  onUpdateFurnace,
  onUpdateCampfire,
  onUpdateChest,
  onClose,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<{ area: 'hotbar' | 'inv' | 'chest'; index: number } | null>(null);
  const [creativeSearch, setCreativeSearch] = useState('');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [tab, setTab] = useState<'main' | 'creative'>(isCreative && mode === 'inventory' ? 'creative' : 'main');
  const [grindstoneSlots, setGrindstoneSlots] = useState<[ItemStack | null, ItemStack | null]>([null, null]);
  const [grindstoneNotice, setGrindstoneNotice] = useState('');

  const handleClose = () => {
    const pending = grindstoneSlots.filter((item): item is ItemStack => !!item);
    if (mode === 'grindstone' && pending.length) {
      const draft = {
        ...player,
        hotbar: player.hotbar.map((item) => item ? { ...item } : null),
        inventory: player.inventory.map((item) => item ? { ...item } : null),
      };
      for (const item of pending) {
        if (addItemToPlayer(draft, item) > 0) {
          setGrindstoneNotice('Make room in your inventory before closing the grindstone.');
          return;
        }
      }
      player.hotbar = draft.hotbar;
      player.inventory = draft.inventory;
      setGrindstoneSlots([null, null]);
      onUpdatePlayer();
    }
    onClose();
  };

  const getSlot = (area: 'hotbar' | 'inv' | 'chest', idx: number): ItemStack | null => {
    if (area === 'hotbar') return player.hotbar[idx];
    if (area === 'inv') return player.inventory[idx];
    return chestSlots ? chestSlots[idx] : null;
  };

  const setSlot = (area: 'hotbar' | 'inv' | 'chest', idx: number, val: ItemStack | null) => {
    if (area === 'hotbar') player.hotbar[idx] = val;
    else if (area === 'inv') player.inventory[idx] = val;
    else if (chestSlots && onUpdateChest) {
      const next = [...chestSlots];
      next[idx] = val;
      onUpdateChest(next);
      return;
    }
    onUpdatePlayer();
  };

  const handleSlotClick = (area: 'hotbar' | 'inv' | 'chest', index: number) => {
    const clicked = getSlot(area, index);
    if (!selectedSlot) {
      if (clicked) setSelectedSlot({ area, index });
      return;
    }
    if (selectedSlot.area === area && selectedSlot.index === index) {
      setSelectedSlot(null);
      return;
    }
    const src = getSlot(selectedSlot.area, selectedSlot.index);
    if (!src) {
      setSelectedSlot(null);
      return;
    }
    const max = ITEM_BY_KEY[src.key]?.maxStack ?? 64;
    if (clicked && clicked.key === src.key && clicked.count < max) {
      const take = Math.min(max - clicked.count, src.count);
      setSlot(area, index, { ...clicked, count: clicked.count + take });
      setSlot(selectedSlot.area, selectedSlot.index, src.count - take <= 0 ? null : { ...src, count: src.count - take });
    } else {
      setSlot(area, index, src);
      setSlot(selectedSlot.area, selectedSlot.index, clicked);
    }
    setSelectedSlot(null);
  };

  const handleEquipArmor = (slot: ArmorSlot) => {
    if (selectedSlot) {
      const item = getSlot(selectedSlot.area, selectedSlot.index);
      const def = item ? ITEM_BY_KEY[item.key] : null;
      if (item && def?.armorSlot === slot) {
        const prev = player.armor[slot];
        player.armor[slot] = item;
        setSlot(selectedSlot.area, selectedSlot.index, prev);
        setSelectedSlot(null);
        return;
      }
    }
    if (player.armor[slot]) {
      const rem = addItemToPlayer(player, player.armor[slot]!);
      if (rem === 0) player.armor[slot] = null;
      onUpdatePlayer();
    }
  };

  const handleDropSelected = () => {
    if (!selectedSlot) return;
    setSlot(selectedSlot.area, selectedSlot.index, null);
    setSelectedSlot(null);
  };

  const handleSort = () => {
    const sorted = sortContainer(player.inventory);
    player.inventory = sorted;
    onUpdatePlayer();
  };

  const hasTable = mode === 'crafting_table';
  const hasFurnace = mode === 'furnace' || mode === 'smoker' || mode === 'blast_furnace';
  const hasSmithingTable = mode === 'smithing_table';
  const recipeStation: Recipe['station'] =
    mode === 'stonecutter' || mode === 'loom' || mode === 'cartography_table'
      ? mode
      : mode === 'crafting_table' || mode === 'smithing_table'
        ? mode
        : 'hand';
  const availableRecipes = useMemo(
    () => RECIPES.filter((r) =>
      r.station === 'hand' ||
      (hasTable && r.station === 'crafting_table') ||
      (hasSmithingTable && r.station === 'smithing_table') ||
      r.station === recipeStation
    ),
    [hasTable, hasSmithingTable, recipeStation]
  );
  const filteredRecipes = useMemo(() => {
    const query = recipeSearch.trim().toLowerCase();
    const matching = query
      ? availableRecipes.filter((recipe) => {
          const outputName = ITEM_BY_KEY[recipe.result.key]?.name || recipe.result.key;
          const ingredientNames = recipe.ingredients.map((item) => ITEM_BY_KEY[item.key]?.name || item.key).join(' ');
          return `${outputName} ${ingredientNames}`.toLowerCase().includes(query);
        })
      : availableRecipes;
    return matching.slice(0, 120);
  }, [availableRecipes, recipeSearch]);

  const filteredCreative = useMemo(() => {
    const q = creativeSearch.trim().toLowerCase();
    return ITEMS.filter((it) => !q || it.name.toLowerCase().includes(q) || it.category.toLowerCase().includes(q));
  }, [creativeSearch]);

  const titleMap: Record<StationMode, string> = {
    inventory: 'Inventory & Crafting',
    crafting_table: 'Workbench (3×3 Recipes)',
    furnace: 'Furnace Smelting',
    smoker: 'Smoker Cooking',
    blast_furnace: 'Blast Furnace Smelting',
    campfire: 'Campfire Cooking',
    stonecutter: 'Stonecutter',
    loom: 'Loom Patterns',
    cartography_table: 'Cartography Table',
    grindstone: 'Grindstone Repair',
    chest: 'Storage Chest',
    anvil: 'Forging Anvil',
    smithing_table: 'Smithing Table',
    trade: 'Frontier Trader',
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 pointer-events-auto">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-[#181d20] border border-[#3d474f] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#2b3339]">
          <div className="flex items-center gap-3">
            <h2 className="font-display font-bold text-lg text-[#f0ede6]">{titleMap[mode]}</h2>
            {isCreative && mode === 'inventory' && (
              <div className="flex gap-1 bg-[#111517] p-0.5 border border-[#2f373d]">
                <button
                  type="button"
                  onClick={() => setTab('creative')}
                  className={`px-2.5 py-1 text-xs ${tab === 'creative' ? 'bg-[#364148] text-white' : 'text-[#9aa5ac]'}`}
                >
                  Creative Catalog
                </button>
                <button
                  type="button"
                  onClick={() => setTab('main')}
                  className={`px-2.5 py-1 text-xs ${tab === 'main' ? 'bg-[#364148] text-white' : 'text-[#9aa5ac]'}`}
                >
                  Backpack & Craft
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Close inventory"
            onClick={handleClose}
            className="w-8 h-8 flex items-center justify-center bg-[#232a2f] border border-[#3c464e] hover:bg-[#2f383f] text-[#e6e2da]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto uc-scroll space-y-5">
          {tab === 'creative' ? (
            <div className="space-y-3">
              <input
                type="text"
                value={creativeSearch}
                onChange={(e) => setCreativeSearch(e.target.value)}
                placeholder="Search blocks, tools, armor, ores, food..."
                className="w-full px-3 py-2 bg-[#111517] border border-[#374148] text-sm text-white focus:outline-none focus:border-[#5fa052]"
              />
              <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-1.5 max-h-64 overflow-y-auto uc-scroll pr-1">
                {filteredCreative.map((it) => (
                  <button
                    key={it.key}
                    type="button"
                    title={`${it.name} (${it.category})`}
                    onClick={() => {
                      addItemToPlayer(player, {
                        key: it.key,
                        count: it.maxStack > 1 ? 64 : 1,
                        durability: it.durability,
                      });
                      onUpdatePlayer();
                    }}
                    className="uc-slot h-12 flex flex-col items-center justify-center hover:border-[#78b86b]"
                  >
                    <ItemIcon itemKey={it.key} tileUrls={tileUrls} size={26} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] gap-5">
              {/* Left: Armor + Inventory + Hotbar */}
              <div className="space-y-4">
                <div className="flex items-start gap-4">
                  {/* Armor column */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-[#9aa5ac] flex items-center gap-1">
                      <Shield className="w-3 h-3" /> Armor
                    </div>
                    {(['helmet', 'chestplate', 'leggings', 'boots'] as ArmorSlot[]).map((slot) => {
                      const stack = player.armor[slot];
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => handleEquipArmor(slot)}
                          title={`Equip ${slot}`}
                          className="uc-slot w-11 h-11 flex items-center justify-center hover:border-[#78a0c9]"
                        >
                          {stack ? (
                            <ItemIcon itemKey={stack.key} tileUrls={tileUrls} size={28} />
                          ) : (
                            <span className="text-[9px] text-[#68737a] uppercase">{slot.slice(0, 4)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Backpack grid (27 slots) */}
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#9aa5ac]">
                      <span>Backpack</span>
                      <div className="flex items-center gap-2">
                        {selectedSlot && (
                          <button
                            type="button"
                            onClick={handleDropSelected}
                            className="text-[#df7c72] hover:underline"
                          >
                            Drop item
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleSort}
                          className="flex items-center gap-1 text-[#b7c2c9] hover:text-white"
                        >
                          <ArrowDownUp className="w-3 h-3" /> Sort
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-9 gap-1">
                      {player.inventory.map((stack, idx) => {
                        const isSel = selectedSlot?.area === 'inv' && selectedSlot.index === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSlotClick('inv', idx)}
                            title={stack ? `${ITEM_BY_KEY[stack.key]?.name} ×${stack.count}` : 'Empty slot'}
                            className={`relative aspect-square flex items-center justify-center ${
                              isSel ? 'uc-slot uc-slot-active' : 'uc-slot hover:border-[#6a767f]'
                            }`}
                          >
                            {stack && <ItemIcon itemKey={stack.key} tileUrls={tileUrls} size={24} />}
                            {stack && stack.count > 1 && (
                              <span className="absolute bottom-0 right-0.5 text-[9px] font-mono-num font-bold text-white">
                                {stack.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Hotbar row */}
                <div className="space-y-1">
                  <div className="text-[11px] text-[#9aa5ac]">Hotbar</div>
                  <div className="grid grid-cols-9 gap-1">
                    {player.hotbar.map((stack, idx) => {
                      const isSel = selectedSlot?.area === 'hotbar' && selectedSlot.index === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSlotClick('hotbar', idx)}
                          title={stack ? `${ITEM_BY_KEY[stack.key]?.name} ×${stack.count}` : 'Empty slot'}
                          className={`relative aspect-square flex items-center justify-center ${
                            isSel ? 'uc-slot uc-slot-active' : 'uc-slot hover:border-[#6a767f]'
                          }`}
                        >
                          {stack && <ItemIcon itemKey={stack.key} tileUrls={tileUrls} size={24} />}
                          {stack && stack.count > 1 && (
                            <span className="absolute bottom-0 right-0.5 text-[9px] font-mono-num font-bold text-white">
                              {stack.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Station-specific Panel */}
              <div className="bg-[#13171a] border border-[#2b3339] p-3.5 space-y-3">
                {mode === 'chest' && chestSlots ? (
                  <>
                    <div className="flex items-center justify-between text-xs text-[#d6d2c9] font-medium">
                      <span className="flex items-center gap-1.5"><Package className="w-3.5 h-3.5 text-[#c99b4a]" /> Chest Storage</span>
                      <button
                        type="button"
                        onClick={() => onUpdateChest?.(sortContainer(chestSlots))}
                        className="text-[11px] text-[#9aa5ac] hover:text-white"
                      >
                        Sort chest
                      </button>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {chestSlots.map((stack, idx) => {
                        const isSel = selectedSlot?.area === 'chest' && selectedSlot.index === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSlotClick('chest', idx)}
                            className={`relative aspect-square flex items-center justify-center ${
                              isSel ? 'uc-slot uc-slot-active' : 'uc-slot hover:border-[#6a767f]'
                            }`}
                          >
                            {stack && <ItemIcon itemKey={stack.key} tileUrls={tileUrls} size={24} />}
                            {stack && stack.count > 1 && (
                              <span className="absolute bottom-0 right-0.5 text-[9px] font-mono-num text-white">
                                {stack.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : hasFurnace && furnace && onUpdateFurnace ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[#e6e1d7] font-medium">
                      <Flame className="w-4 h-4 text-[#e0933b]" />
                      {mode === 'smoker' ? 'Food Cooking Chamber' : mode === 'blast_furnace' ? 'Ore Smelting Chamber' : 'Smelting Chamber'}
                    </div>
                    <p className="text-[11px] text-[#9aa5ac]">
                      {mode === 'smoker'
                        ? 'Cook food twice as fast as a regular furnace. Use coal, charcoal or wooden fuel.'
                        : mode === 'blast_furnace'
                        ? 'Smelt ores and raw metals twice as fast as a regular furnace. Use coal, charcoal or wooden fuel.'
                        : 'Smelt ores, raw metals, food, sand, clay, cactus, sponges and wood using coal, charcoal or wooden fuel.'}
                    </p>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedSlot) {
                            const item = getSlot(selectedSlot.area, selectedSlot.index);
                            if (item) {
                              onUpdateFurnace({ ...furnace, input: item });
                              setSlot(selectedSlot.area, selectedSlot.index, furnace.input);
                              setSelectedSlot(null);
                            }
                          } else if (furnace.input) {
                            addItemToPlayer(player, furnace.input);
                            onUpdateFurnace({ ...furnace, input: null });
                            onUpdatePlayer();
                          }
                        }}
                        className="uc-slot w-14 h-14 flex flex-col items-center justify-center"
                        title="Input ore/material"
                      >
                        {furnace.input ? <ItemIcon itemKey={furnace.input.key} tileUrls={tileUrls} size={28} /> : <span className="text-[9px] text-[#77828a]">Input</span>}
                      </button>
                      <div className="flex-1 h-2 bg-[#23292e]">
                        <div className="h-full bg-[#e0933b]" style={{ width: `${Math.min(100, furnace.progress * 100)}%` }} />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (furnace.output) {
                            addItemToPlayer(player, furnace.output);
                            onUpdateFurnace({ ...furnace, output: null });
                            onUpdatePlayer();
                          }
                        }}
                        className="uc-slot w-14 h-14 flex flex-col items-center justify-center"
                        title="Take smelted output"
                      >
                        {furnace.output ? <ItemIcon itemKey={furnace.output.key} tileUrls={tileUrls} size={28} /> : <span className="text-[9px] text-[#77828a]">Output</span>}
                      </button>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedSlot) {
                            const item = getSlot(selectedSlot.area, selectedSlot.index);
                            if (item) {
                              onUpdateFurnace({ ...furnace, fuel: item });
                              setSlot(selectedSlot.area, selectedSlot.index, furnace.fuel);
                              setSelectedSlot(null);
                            }
                          }
                        }}
                        className="uc-slot w-12 h-12 flex flex-col items-center justify-center"
                        title="Fuel (coal/wood)"
                      >
                        {furnace.fuel ? <ItemIcon itemKey={furnace.fuel.key} tileUrls={tileUrls} size={22} /> : <span className="text-[9px] text-[#77828a]">Fuel</span>}
                      </button>
                      <div className="text-[11px] text-[#9aa5ac]">
                        Fuel remaining: <span className="font-mono-num text-[#e6e1d7]">{Math.round(furnace.fuelLeft)}s</span>
                      </div>
                    </div>
                  </div>
                ) : mode === 'grindstone' ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[#e6e1d7] font-medium">
                      <Hammer className="w-4 h-4 text-[#c2c6c9]" /> Tool Repair
                    </div>
                    <p className="text-[11px] text-[#9aa5ac]">
                      Combine two matching durable non-combat tools. The result restores their remaining durability plus a small bonus.
                    </p>
                    <div className="flex items-center justify-center gap-3 py-3">
                      {grindstoneSlots.map((item, index) => (
                        <button
                          key={index}
                          type="button"
                          onClick={() => {
                            if (selectedSlot) {
                              const picked = getSlot(selectedSlot.area, selectedSlot.index);
                              if (!picked || picked.count !== 1 || !repairAtGrindstone(picked, picked) || grindstoneSlots[index]) return;
                              setGrindstoneSlots((slots) => slots.map((entry, slotIndex) =>
                                slotIndex === index ? { ...picked } : entry
                              ) as [ItemStack | null, ItemStack | null]);
                              setSlot(selectedSlot.area, selectedSlot.index, null);
                              setSelectedSlot(null);
                              onUpdatePlayer();
                            } else if (item) {
                              const remaining = addItemToPlayer(player, item);
                              if (remaining <= 0) {
                                setGrindstoneSlots((slots) => slots.map((entry, slotIndex) =>
                                  slotIndex === index ? null : entry
                                ) as [ItemStack | null, ItemStack | null]);
                                setGrindstoneNotice('');
                                onUpdatePlayer();
                              }
                            }
                          }}
                          className="uc-slot w-14 h-14 flex items-center justify-center"
                          title={item ? 'Return tool to inventory' : 'Place a tool here'}
                        >
                          {item ? <ItemIcon itemKey={item.key} tileUrls={tileUrls} size={28} /> : <span className="text-[9px] text-[#77828a]">Tool</span>}
                        </button>
                      ))}
                      <span className="text-[#77828a]">→</span>
                      <button
                        type="button"
                        onClick={() => {
                          const result = repairAtGrindstone(grindstoneSlots[0], grindstoneSlots[1]);
                          if (!result) return;
                          if (addItemToPlayer(player, result) > 0) {
                            setGrindstoneNotice('Make room in your inventory before collecting the repaired tool.');
                            return;
                          }
                          setGrindstoneSlots([null, null]);
                          setGrindstoneNotice('');
                          setSelectedSlot(null);
                          onUpdatePlayer();
                        }}
                        className="uc-slot w-14 h-14 flex items-center justify-center"
                        title="Collect repaired tool"
                      >
                        {repairAtGrindstone(grindstoneSlots[0], grindstoneSlots[1])
                          ? <ItemIcon itemKey={repairAtGrindstone(grindstoneSlots[0], grindstoneSlots[1])!.key} tileUrls={tileUrls} size={28} />
                          : <span className="text-[9px] text-[#77828a]">Output</span>}
                      </button>
                    </div>
                    {grindstoneNotice && <p className="text-[11px] text-[#e0a35a]">{grindstoneNotice}</p>}
                    <p className="text-[10px] text-[#6f7b82]">Select a pickaxe, shovel, hoe, shears, fishing rod, or flint and steel in your inventory, then tap an input slot.</p>
                  </div>
                ) : mode === 'campfire' && campfire && onUpdateCampfire ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[#e6e1d7] font-medium">
                      <Flame className="w-4 h-4 text-[#e0933b]" /> Four-Slot Campfire
                    </div>
                    <p className="text-[11px] text-[#9aa5ac]">
                      Cook raw food in four independent slots. Campfires need no fuel; each item takes 30 seconds.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {campfire.slots.map((slot, index) => (
                        <div key={index} className="flex items-center gap-2 border border-[#30383d] bg-[#111517] p-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedSlot) {
                                const item = getSlot(selectedSlot.area, selectedSlot.index);
                                if (!item || !canCookOnCampfire(item.key) || slot.input) return;
                                const nextSlots = campfire.slots.map((entry, slotIndex) =>
                                  slotIndex === index ? { ...entry, input: { ...item, count: 1 }, progress: 0 } : entry
                                );
                                onUpdateCampfire({ ...campfire, slots: nextSlots });
                                setSlot(
                                  selectedSlot.area,
                                  selectedSlot.index,
                                  item.count > 1 ? { ...item, count: item.count - 1 } : null
                                );
                                setSelectedSlot(null);
                              } else if (slot.input) {
                                const remaining = addItemToPlayer(player, slot.input);
                                const nextSlots = campfire.slots.map((entry, slotIndex) =>
                                  slotIndex === index
                                    ? { ...entry, input: remaining > 0 ? { ...slot.input!, count: remaining } : null, progress: remaining > 0 ? slot.progress : 0 }
                                    : entry
                                );
                                onUpdateCampfire({ ...campfire, slots: nextSlots });
                                onUpdatePlayer();
                              }
                            }}
                            className="uc-slot w-12 h-12 flex items-center justify-center"
                            title="Insert or remove raw food"
                          >
                            {slot.input ? <ItemIcon itemKey={slot.input.key} tileUrls={tileUrls} size={24} /> : <span className="text-[9px] text-[#77828a]">Food</span>}
                          </button>
                          <div className="w-16 h-2 bg-[#23292e]">
                            <div className="h-full bg-[#e0933b]" style={{ width: `${Math.min(100, slot.progress * 100)}%` }} />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (!slot.output) return;
                              const remaining = addItemToPlayer(player, slot.output);
                              onUpdateCampfire({
                                ...campfire,
                                slots: campfire.slots.map((entry, slotIndex) =>
                                  slotIndex === index
                                    ? { ...entry, output: remaining > 0 ? { ...slot.output!, count: remaining } : null }
                                    : entry
                                ),
                              });
                              onUpdatePlayer();
                            }}
                            className="uc-slot w-12 h-12 flex items-center justify-center"
                            title="Collect cooked food"
                          >
                            {slot.output ? <ItemIcon itemKey={slot.output.key} tileUrls={tileUrls} size={24} /> : <span className="text-[9px] text-[#77828a]">Ready</span>}
                          </button>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] text-[#6f7b82]">Select a food item in your inventory, then tap an empty food slot. Tap the output slot to collect it.</p>
                  </div>
                ) : mode === 'trade' ? (
                  <div className="space-y-2.5">
                    <div className="text-xs font-medium text-[#e8e3d9]">Frontier Trader Offers</div>
                    {VILLAGER_TRADES.map((t) => {
                      const canAfford = countItemInPlayer(player, t.give.key) >= t.give.count;
                      return (
                        <div key={t.id} className="flex items-center justify-between gap-2 p-2 bg-[#1a2024] border border-[#2d353b]">
                          <div className="flex items-center gap-2 text-xs">
                            <ItemIcon itemKey={t.give.key} tileUrls={tileUrls} size={20} />
                            <span className="font-mono-num">{t.give.count}</span>
                            <span className="text-[#78848c]">→</span>
                            <ItemIcon itemKey={t.receive.key} tileUrls={tileUrls} size={20} />
                            <span className="font-mono-num text-[#e8e3d9]">{t.receive.count} {ITEM_BY_KEY[t.receive.key]?.name}</span>
                          </div>
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => {
                              if (consumeItemFromPlayer(player, t.give.key, t.give.count)) {
                                addItemToPlayer(player, { key: t.receive.key, count: t.receive.count });
                                onUpdatePlayer();
                              }
                            }}
                            className="px-2.5 py-1 text-xs uc-btn-primary disabled:opacity-40"
                          >
                            Trade
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : mode === 'anvil' ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#e8e3d9]">
                      <Sparkles className="w-4 h-4 text-[#8ea8db]" /> Quick Repair & Enchant
                    </div>
                    <p className="text-[11px] text-[#9aa5ac]">
                      Select any tool/weapon in your inventory, then spend XP levels to restore durability or add Sharpness/Efficiency.
                    </p>
                    <button
                      type="button"
                      disabled={!selectedSlot || player.level < 1}
                      onClick={() => {
                        if (!selectedSlot || player.level < 1) return;
                        const s = getSlot(selectedSlot.area, selectedSlot.index);
                        if (!s) return;
                        const def = ITEM_BY_KEY[s.key];
                        if (!def?.durability) return;
                        player.level -= 1;
                        setSlot(selectedSlot.area, selectedSlot.index, {
                          ...s,
                          durability: def.durability,
                          enchantment: def.toolKind === 'sword' ? 'sharpness' : 'efficiency',
                        });
                      }}
                      className="uc-btn-primary px-3 py-2 text-xs w-full disabled:opacity-40"
                    >
                      Repair & Enchant (1 XP Level · Current: {player.level})
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-xs text-[#e8e3d9] font-medium">
                      <span className="flex items-center gap-1.5"><Hammer className="w-3.5 h-3.5 text-[#75b568]" /> Crafting Recipes <span className="text-[10px] text-[#849098]">({availableRecipes.length})</span></span>
                      {mode === 'inventory' && <span className="text-[11px] text-[#8d989f]">Use Workbench for more</span>}
                    </div>
                    <input
                      type="search"
                      value={recipeSearch}
                      onChange={(event) => setRecipeSearch(event.target.value)}
                      placeholder="Search recipes or ingredients…"
                      aria-label="Search crafting recipes"
                      className="w-full bg-[#111719] border border-[#354047] px-2.5 py-2 text-xs text-[#e8e3d9] outline-none focus:border-[#75b568]"
                    />
                    <div className="text-[10px] text-[#849098]">
                      Showing {filteredRecipes.length} of {availableRecipes.length} recipes{availableRecipes.length > 120 && !recipeSearch.trim() ? ' · search to find more' : ''}
                    </div>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto uc-scroll pr-1">
                      {filteredRecipes.map((r) => {
                        const ok = canCraftRecipe(player, r.id, hasTable, hasSmithingTable, recipeStation);
                        const outName = ITEM_BY_KEY[r.result.key]?.name || r.result.key;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            disabled={!ok}
                            onClick={() => {
                              if (craftRecipe(player, r.id, hasTable, hasSmithingTable, recipeStation)) onUpdatePlayer();
                            }}
                            className={`w-full flex items-center justify-between gap-2 p-1.5 text-left border ${
                              ok
                                ? 'bg-[#1d2428] border-[#44633e] hover:bg-[#243023]'
                                : 'bg-[#151a1d] border-[#252c31] opacity-55 cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <ItemIcon itemKey={r.result.key} tileUrls={tileUrls} size={24} />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[#eeeae1] truncate">
                                  {outName} {r.result.count > 1 ? `×${r.result.count}` : ''}
                                </div>
                                <div className="text-[10px] text-[#9aa5ac] truncate">
                                  {r.ingredients.map((i) => `${i.count} ${ITEM_BY_KEY[i.key]?.name || i.key}`).join(' + ')}
                                </div>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono-num text-[#79bd6c] shrink-0">
                              {ok ? 'CRAFT' : 'NEED'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
