import { DEFAULT_KITS, DEFAULT_SETTINGS } from './registry';
import { CustomKit, GameMode, GameSettings, PlayerState, SavedWorldData, WorldSettings } from './types';

const DB_NAME = 'unstablecraft_db';
const DB_VERSION = 1;
const STORE_WORLDS = 'worlds';
const STORE_KITS = 'kits';
const LS_SETTINGS_KEY = 'unstablecraft_settings_v1';

export function createInitialPlayer(mode: GameMode, x = 5.5, y = 26.5, z = 13.5): PlayerState {
  const isCreative = mode === 'creative';
  return {
    x,
    y,
    z,
    yaw: -0.16, // face north toward starter cabin around (7, z~5)
    pitch: -0.05,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: false,
    health: 20,
    maxHealth: 20,
    hunger: 20,
    maxHunger: 20,
    saturation: 5,
    xp: 0,
    level: 0,
    selectedSlot: 0,
    hotbar: isCreative
      ? [
          { key: 'grass_block', count: 64 },
          { key: 'stone_bricks', count: 64 },
          { key: 'oak_planks', count: 64 },
          { key: 'glass', count: 64 },
          { key: 'lantern', count: 64 },
          { key: 'crafting_table', count: 16 },
          { key: 'furnace', count: 16 },
          { key: 'diamond_pickaxe', count: 1, durability: 900 },
          { key: 'diamond_sword', count: 1, durability: 900 },
        ]
      : [
          { key: 'wood_pickaxe', count: 1, durability: 59 },
          { key: 'wood_axe', count: 1, durability: 59 },
          { key: 'wood_sword', count: 1, durability: 59 },
          { key: 'torch', count: 8 },
          { key: 'bread', count: 4 },
          { key: 'oak_planks', count: 16 },
          null,
          null,
          null,
        ],
    inventory: new Array(27).fill(null),
    armor: { helmet: null, chestplate: null, leggings: null, boots: null },
    effects: [],
    isFlying: false,
  };
}

export function createSeededWorld(
  name: string,
  seed: string,
  mode: GameMode,
  difficulty: WorldSettings['difficulty'],
  opts?: { structures?: boolean; caves?: boolean; flatWorld?: boolean }
): SavedWorldData {
  const id = `w_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const now = Date.now();
  return {
    settings: {
      id,
      name: name.trim() || 'New Frontier',
      seed: seed.trim() || `${Math.floor(Math.random() * 999999)}`,
      mode,
      difficulty,
      structures: opts?.structures ?? true,
      caves: opts?.caves ?? true,
      flatWorld: opts?.flatWorld ?? false,
      createdAt: now,
      lastPlayed: now,
      version: 1,
      worldTime: 6200,
      weather: 'clear',
    },
    player: createInitialPlayer(mode, 8.5, 27.5, 13.5),
    modifications: {},
    chests: {
      '10,26,3': [
        { key: 'oak_log', count: 8 },
        { key: 'coal', count: 6 },
        { key: 'iron_ingot', count: 3 },
        { key: 'apple', count: 4 },
        { key: 'wheat_seeds', count: 8 },
        null, null, null, null, null, null, null, null, null, null, null, null, null,
      ],
    },
    furnaces: {},
  };
}

// ---------------------------------------------------------------------------
// Settings Persistence (localStorage)
// ---------------------------------------------------------------------------
export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_SETTINGS.keyBindings } };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      keyBindings: { ...DEFAULT_SETTINGS.keyBindings, ...(parsed.keyBindings || {}) },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_SETTINGS.keyBindings } };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage quota ignored cleanly
  }
}

// ---------------------------------------------------------------------------
// IndexedDB Persistence for Worlds & Kits
// ---------------------------------------------------------------------------
function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_WORLDS)) {
          db.createObjectStore(STORE_WORLDS, { keyPath: 'settings.id' });
        }
        if (!db.objectStoreNames.contains(STORE_KITS)) {
          db.createObjectStore(STORE_KITS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listWorlds(): Promise<SavedWorldData[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_WORLDS, 'readonly');
      const store = tx.objectStore(STORE_WORLDS);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result || []) as SavedWorldData[];
        list.sort((a, b) => b.settings.lastPlayed - a.settings.lastPlayed);
        resolve(list);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveWorld(world: SavedWorldData): Promise<void> {
  world.settings.lastPlayed = Date.now();
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_WORLDS, 'readwrite');
      tx.objectStore(STORE_WORLDS).put(world);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteWorld(worldId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_WORLDS, 'readwrite');
      tx.objectStore(STORE_WORLDS).delete(worldId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadKits(): Promise<CustomKit[]> {
  const db = await openDb();
  if (!db) return [...DEFAULT_KITS];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KITS, 'readonly');
      const req = tx.objectStore(STORE_KITS).getAll();
      req.onsuccess = () => {
        const saved = (req.result || []) as CustomKit[];
        const merged = [...DEFAULT_KITS];
        for (const k of saved) {
          const idx = merged.findIndex((m) => m.id === k.id);
          if (idx >= 0) merged[idx] = k;
          else merged.push(k);
        }
        resolve(merged);
      };
      req.onerror = () => resolve([...DEFAULT_KITS]);
    } catch {
      resolve([...DEFAULT_KITS]);
    }
  });
}

export async function saveKit(kit: CustomKit): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KITS, 'readwrite');
      tx.objectStore(STORE_KITS).put(kit);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteKit(kitId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KITS, 'readwrite');
      tx.objectStore(STORE_KITS).delete(kitId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function exportBackupJson(): Promise<string> {
  const [worlds, kits] = await Promise.all([listWorlds(), loadKits()]);
  const settings = loadSettings();
  return JSON.stringify(
    {
      app: 'UNSTABLECRAFT',
      backupVersion: 1,
      exportedAt: new Date().toISOString(),
      settings,
      worlds,
      kits: kits.filter((k) => !k.isDefault),
    },
    null,
    2
  );
}

export interface BackupImportResult {
  worldsImported: number;
  kitsImported: number;
  worldsSkipped: number;
  kitsSkipped: number;
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRestorableWorld(value: unknown): value is SavedWorldData {
  if (!isRecord(value) || !isRecord(value.settings) || !isRecord(value.player)) return false;
  const settings = value.settings;
  const player = value.player;
  return typeof settings.id === 'string' && settings.id.length > 0 &&
    typeof settings.name === 'string' && typeof settings.seed === 'string' &&
    ['survival', 'creative', 'spectator'].includes(settings.mode) &&
    Array.isArray(player.hotbar) && player.hotbar.length === 9 &&
    Array.isArray(player.inventory) && player.inventory.length === 27 &&
    isRecord(player.armor) && isRecord(value.modifications) &&
    isRecord(value.chests) && isRecord(value.furnaces);
}

function isRestorableKit(value: unknown): value is CustomKit {
  return isRecord(value) && typeof value.id === 'string' && value.id.length > 0 &&
    typeof value.name === 'string' && Array.isArray(value.items) && isRecord(value.armor);
}

export async function importBackupJson(json: string): Promise<BackupImportResult> {
  const data: unknown = JSON.parse(json);
  if (!isRecord(data) || data.app !== 'UNSTABLECRAFT' || data.backupVersion !== 1) {
    throw new Error('Unsupported or invalid Unstablecraft backup.');
  }

  if (data.settings !== undefined) {
    if (!isRecord(data.settings)) throw new Error('Backup settings are invalid.');
    saveSettings({
      ...DEFAULT_SETTINGS,
      ...data.settings,
      keyBindings: { ...DEFAULT_SETTINGS.keyBindings, ...(isRecord(data.settings.keyBindings) ? data.settings.keyBindings : {}) },
    });
  }

  const worlds = Array.isArray(data.worlds) ? data.worlds : [];
  const kits = Array.isArray(data.kits) ? data.kits : [];
  let worldsImported = 0;
  let kitsImported = 0;
  let worldsSkipped = 0;
  let kitsSkipped = 0;

  for (const world of worlds) {
    if (!isRestorableWorld(world)) {
      worldsSkipped++;
      continue;
    }
    await saveWorld(world);
    worldsImported++;
  }

  for (const kit of kits) {
    if (!isRestorableKit(kit)) {
      kitsSkipped++;
      continue;
    }
    await saveKit(kit);
    kitsImported++;
  }

  return { worldsImported, kitsImported, worldsSkipped, kitsSkipped };
}
