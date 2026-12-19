export type GameMode = 'survival' | 'creative' | 'spectator';
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard' | 'expert';
export type ResourcePackId = 'natural' | 'crisp' | 'warm_earth';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type WeatherType = 'clear' | 'rain' | 'snow';

export type ItemCategory =
  | 'natural'
  | 'stone'
  | 'soil'
  | 'wood'
  | 'leaves'
  | 'plant'
  | 'ore'
  | 'mineral'
  | 'building'
  | 'decorative'
  | 'functional'
  | 'storage'
  | 'lighting'
  | 'mechanism'
  | 'nether'
  | 'end'
  | 'tool'
  | 'weapon'
  | 'armor'
  | 'food'
  | 'potion'
  | 'material'
  | 'spawn'
  | 'utility';

export type SoundMaterial = 'grass' | 'stone' | 'wood' | 'sand' | 'glass' | 'metal' | 'water' | 'snow' | 'foliage';

export type ArmorSlot = 'helmet' | 'chestplate' | 'leggings' | 'boots';
export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'mace' | 'hoe' | 'fishing_rod' | 'bow';

export interface BlockDef {
  id: number;
  key: string;
  name: string;
  category: ItemCategory;
  hardness: number; // seconds with bare hand; -1 unbreakable
  transparent: boolean;
  solid: boolean;
  liquid?: boolean;
  cutout?: boolean; // leaves, plants, glass
  cross?: boolean; // rendered as X quad (plants/flowers/saplings/torch)
  emissive?: number; // 0-15 light feel
  sound: SoundMaterial;
  textures: {
    top: string;
    bottom: string;
    side: string;
  };
  preferredTool?: ToolKind;
  requiresToolTier?: number; // minimum pickaxe harvest tier: stone=2, iron=3, diamond=4
  drop?: string; // item key
  dropCount?: number;
  flammable?: boolean;
  interactable?: 'crafting_table' | 'furnace' | 'smoker' | 'blast_furnace' | 'campfire' | 'stonecutter' | 'loom' | 'cartography_table' | 'grindstone' | 'chest' | 'bed' | 'lever' | 'anvil' | 'smithing_table';
}

export interface ItemDef {
  key: string;
  name: string;
  category: ItemCategory;
  maxStack: number;
  blockId?: number;
  color: string; // icon fallback/accent hex
  toolKind?: ToolKind;
  toolTier?: number; // 1 wood, 2 stone, 3 iron, 4 gold, 5 diamond
  durability?: number;
  damage?: number;
  miningSpeed?: number;
  armorSlot?: ArmorSlot;
  armorPoints?: number;
  foodPoints?: number;
  saturation?: number;
  potionEffect?: 'swiftness' | 'healing' | 'strength' | 'regen' | 'night_vision';
  projectileKind?: 'arrow' | 'trident' | 'egg' | 'wind_charge' | 'firework';
  spawnEntity?: EntityKind;
  iconKey?: string;
}

export interface ItemStack {
  key: string;
  count: number;
  durability?: number;
  enchantment?: 'sharpness' | 'efficiency' | 'protection' | 'unbreaking';
}

export interface Recipe {
  id: string;
  station: 'hand' | 'crafting_table' | 'furnace' | 'smithing_table' | 'stonecutter' | 'loom' | 'cartography_table';
  result: ItemStack;
  ingredients: { key: string; count: number }[];
  pattern?: string[]; // 2x2 or 3x3 visual hint
  cookTime?: number;
}

export type DimensionId = 'overworld' | 'nether' | 'end';

export interface WorldSettings {
  id: string;
  dimension?: DimensionId;
  name: string;
  seed: string;
  mode: GameMode;
  difficulty: Difficulty;
  structures: boolean;
  caves: boolean;
  flatWorld: boolean;
  createdAt: number;
  lastPlayed: number;
  version: number;
  worldTime: number; // 0-24000 ticks (6000 = noon)
  weather: WeatherType;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
  health: number;
  maxHealth: number;
  hunger: number;
  maxHunger: number;
  saturation: number;
  xp: number;
  level: number;
  selectedSlot: number;
  hotbar: (ItemStack | null)[]; // length 9
  inventory: (ItemStack | null)[]; // length 27
  armor: Record<ArmorSlot, ItemStack | null>;
  effects: { id: string; name: string; remaining: number }[];
  isFlying: boolean;
  faction?: string;
  characterId?: string;
}

export interface FurnaceState {
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  progress: number;
  fuelLeft: number;
  fuelMax: number;
  station?: 'furnace' | 'smoker' | 'blast_furnace';
}

export interface CampfireSlot {
  input: ItemStack | null;
  output: ItemStack | null;
  progress: number;
}

export interface CampfireState {
  slots: CampfireSlot[];
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
}

export interface DimensionSavedState {
  modifications: Record<string, number>;
  chests: Record<string, (ItemStack | null)[]>;
  furnaces: Record<string, FurnaceState>;
  campfires?: Record<string, CampfireState>;
  droppedItems?: { x: number; y: number; z: number; key: string; count: number }[];
  entities?: EntityData[];
  spawnPoint?: SpawnPoint;
  playerPosition: { x: number; y: number; z: number; yaw: number; pitch: number };
  worldTime: number;
  weather: WeatherType;
}

export interface SavedWorldData {
  settings: WorldSettings;
  player: PlayerState;
  spawnPoint?: SpawnPoint;
  modifications: Record<string, number>; // "x,y,z" -> blockId
  chests: Record<string, (ItemStack | null)[]>;
  furnaces: Record<string, FurnaceState>;
  campfires?: Record<string, CampfireState>;
  droppedItems?: { x: number; y: number; z: number; key: string; count: number }[];
  entities?: EntityData[];
  dimensions?: Partial<Record<DimensionId, DimensionSavedState>>;
}

export interface KeyBindings {
  forward: string;
  backward: string;
  left: string;
  right: string;
  jump: string;
  sprint: string;
  inventory: string;
  drop: string;
  chat: string;
  fly: string;
  pause: string;
}

export interface GameSettings {
  sensitivity: number; // 0.2 - 2.5
  graphics: GraphicsQuality;
  renderDistance: number; // 2 - 6 chunks
  fov: number; // 55 - 100
  masterVolume: number; // 0 - 1
  musicVolume: number; // 0 - 1
  sfxVolume: number; // 0 - 1
  muted: boolean;
  particles: boolean;
  shadows: boolean;
  vsync: boolean;
  mobileControls: 'auto' | 'on' | 'off';
  uiScale: number; // 0.85 - 1.2
  keyBindings: KeyBindings;
  resourcePack: ResourcePackId;
  selectedSkinId: string;
  playerName: string;
  enabledMods: string[];
}

export type EntityKind =
  | 'sheep'
  | 'cow'
  | 'pig'
  | 'stalker'
  | 'archer'
  | 'cinder'
  | 'sentinel'
  | 'carp'
  | 'hawk'
  | 'chicken'
  | 'end_crystal'
  | 'villager'
  | 'fighter';

export type EntityBehavior = 'passive' | 'hostile' | 'neutral' | 'aquatic' | 'flying' | 'npc';

export interface EntityData {
  id: string;
  kind: EntityKind;
  name: string;
  behavior: EntityBehavior;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  onGround: boolean;
  hp: number;
  maxHp: number;
  faction?: string;
  isAi: boolean;
  isMainCharacter?: boolean;
  weapon?: string;
  armorTier?: number;
  attackCooldown: number;
  windupTimer: number;
  hitFlash: number;
  koTimer: number;
  wanderTimer: number;
  wanderYaw: number;
  breedCooldown?: number;
  loveTimer?: number;
  isBaby?: boolean;
  babyGrowTimer?: number;
  eggTimer?: number;
  grazeTimer?: number;
  woolReady?: boolean;
  customName?: string;
  tamed?: boolean;
  color: string;
  accentColor: string;
  walkPhase: number;
}

export interface CustomKit {
  id: string;
  name: string;
  description: string;
  items: ItemStack[];
  armor: Record<ArmorSlot, ItemStack | null>;
  isDefault?: boolean;
  eventId?: string;
  factionId?: string;
}

export interface SmpFaction {
  id: string;
  name: string;
  color: string;
  accent: string;
  tagline: string;
  spawnOffset: [number, number, number];
  defaultKitId: string;
}

export interface SmpCharacter {
  id: string;
  name: string;
  factionId: string;
  role: string;
  kitId: string;
  maxHp: number;
  color: string;
  takenByAi?: boolean;
  isPlayer?: boolean;
}

export interface SmpEvent {
  id: string;
  name: string;
  category: string;
  description: string;
  interpretationNote: string;
  mapStyle: 'plains_fort' | 'farlands_rift' | 'shadow_citadel' | 'law_courtyard' | 'prison_vault' | 'great_sea' | 'royal_keep' | 'empire_valley' | 'duel_ridge' | 'frontier_town' | 'mist_gorge' | 'final_citadel';
  maxPlayers: number;
  defaultNpcCount: number;
  accent: string;
  rules: string[];
  factions: SmpFaction[];
  characters: SmpCharacter[];
}

export interface SmpSessionConfig {
  eventId: string;
  factionId: string;
  characterId: string | null;
  kitId: string;
  npcCount: number;
  npcDifficulty: 'easy' | 'normal' | 'hard' | 'expert';
  maxPlayers: number;
  spectator: boolean;
  paused: boolean;
  votes: Record<string, string>;
  ready: boolean;
  timeOverride?: number;
}

export interface SkinPreset {
  id: string;
  name: string;
  description: string;
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  boots: string;
  accent: string;
}

export interface ModEntry {
  id: string;
  name: string;
  version: string;
  author: string;
  type: 'content_extension' | 'gameplay_rule' | 'utility';
  description: string;
  apiLevel: string;
  compatibility: string;
  enabledByDefault: boolean;
  effectNote: string;
}

export interface PlayerHudSnapshot {
  health: number;
  maxHealth: number;
  hunger: number;
  maxHunger: number;
  armorPoints: number;
  xp: number;
  level: number;
  x: number;
  y: number;
  z: number;
  biome: string;
  worldTime: number;
  weather: WeatherType;
  selectedSlot: number;
  targetBlockName: string | null;
  targetBlockKey: string | null;
  targetEntityName: string | null;
  mode: GameMode;
  isFlying: boolean;
  pointerLocked: boolean;
  fps: number;
  loadedChunks: number;
  entityCount: number;
  damageFlash: number;
  miningProgress: number;
  activeEffect: string | null;
  smpPaused?: boolean;
  smpFactionName?: string;
  smpFactionCounts?: { id: string; name: string; color: string; count: number }[];
  smpMatchTime?: number;
  nearbyNpc?: { id: string; name: string; kind: EntityKind; canTrade: boolean } | null;
}

export type AppScreen =
  | 'launcher'
  | 'singleplayer'
  | 'multiplayer'
  | 'smp_event'
  | 'kits'
  | 'settings'
  | 'skins'
  | 'packs'
  | 'mods'
  | 'profile'
  | 'updates'
  | 'loading'
  | 'playing';
