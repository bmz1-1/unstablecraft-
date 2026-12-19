import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Blocks,
  Globe,
  Layers,
  Newspaper,
  Palette,
  Play,
  RotateCcw,
  Save,
  Settings as SettingsIcon,
  Shield,
  User,
  Users,
  X,
} from 'lucide-react';
import { GameHud } from './components/GameHud';
import { InventoryModal, StationMode } from './components/InventoryModal';
import {
  ModsPanel,
  ProfilePanel,
  ResourcePacksPanel,
  SettingsPanel,
  SingleplayerPanel,
  SkinsPanel,
  UpdatesPanel,
} from './components/LauncherPanels';
import { KitEditorPanel, MultiplayerPanel, SmpEventLobby } from './components/MultiplayerPanels';
import { executeCommand } from './game/commands';
import type { VoxelEngine } from './game/engine/VoxelEngine';
import { createCampfireState, tickCampfire, tickFurnace } from './game/inventory';
import { DEFAULT_KITS, LAUNCHER_NEWS, SKIN_PRESETS } from './game/registry';
import { getSmpEvent } from './game/smpData';
import {
  createInitialPlayer,
  createSeededWorld,
  deleteKit,
  deleteWorld,
  listWorlds,
  loadKits,
  loadSettings,
  saveKit,
  saveSettings,
  saveWorld,
} from './game/storage';
import {
  AppScreen,
  CampfireState,
  CustomKit,
  Difficulty,
  FurnaceState,
  GameMode,
  GameSettings,
  ItemStack,
  PlayerHudSnapshot,
  SavedWorldData,
  SmpEvent,
  SmpSessionConfig,
} from './game/types';

interface ChatLine {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'combat';
}

const INITIAL_HUD: PlayerHudSnapshot = {
  health: 20,
  maxHealth: 20,
  hunger: 20,
  maxHunger: 20,
  armorPoints: 0,
  xp: 0,
  level: 0,
  x: 0,
  y: 26,
  z: 14,
  biome: 'Grasslands',
  worldTime: 6200,
  weather: 'clear',
  selectedSlot: 0,
  targetBlockName: null,
  targetBlockKey: null,
  targetEntityName: null,
  mode: 'survival',
  isFlying: false,
  pointerLocked: false,
  fps: 60,
  loadedChunks: 9,
  entityCount: 0,
  damageFlash: 0,
  miningProgress: 0,
  activeEffect: null,
};

const UnstablecraftLogo: React.FC = () => (
  <div className="flex items-center gap-3 select-none">
    <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
      {/* Crisp isometric voxel cube emblem */}
      <polygon points="20,2 37,11 20,20 3,11" fill="#6ab05a" stroke="#161b1e" strokeWidth="1.8" />
      <polygon points="3,11 20,20 20,38 3,29" fill="#7d593b" stroke="#161b1e" strokeWidth="1.8" />
      <polygon points="37,11 20,20 20,38 37,29" fill="#593f2a" stroke="#161b1e" strokeWidth="1.8" />
      {/* Grass lip */}
      <polygon points="3,11 20,20 20,25 3,16" fill="#4f8f43" />
      <polygon points="37,11 20,20 20,25 37,16" fill="#3f7335" />
    </svg>
    <div className="leading-none">
      <div className="font-display font-extrabold text-xl tracking-tight text-[#f4f1ea]">
        UNSTABLE<span className="text-[#72b864]">CRAFT</span>
      </div>
      <div className="text-[11px] text-[#8f9aa1] mt-1 font-mono-num">Version 0.9.2 · Sandbox</div>
    </div>
  </div>
);

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<VoxelEngine | null>(null);
  const enginePromiseRef = useRef<Promise<VoxelEngine> | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [engineLoadFailed, setEngineLoadFailed] = useState(false);

  const [screen, setScreen] = useState<AppScreen>('launcher');
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [worlds, setWorlds] = useState<SavedWorldData[]>([]);
  const [kits, setKits] = useState<CustomKit[]>(DEFAULT_KITS);
  const [tileUrls, setTileUrls] = useState<Record<string, string>>({});
  const [hud, setHud] = useState<PlayerHudSnapshot>(INITIAL_HUD);
  const [activeWorld, setActiveWorld] = useState<SavedWorldData | null>(null);
  const [invTick, setInvTick] = useState(0);

  const [selectedEvent, setSelectedEvent] = useState<SmpEvent | null>(null);
  const [smpSession, setSmpSession] = useState<SmpSessionConfig | null>(null);

  const [paused, setPaused] = useState(false);
  const [dead, setDead] = useState(false);
  const [stationMode, setStationMode] = useState<StationMode | null>(null);
  const [activeStationKey, setActiveStationKey] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatLog, setChatLog] = useState<ChatLine[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadingMsg, setLoadingMsg] = useState('Generating terrain chunks...');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const pushChat = useCallback((text: string, tone: 'info' | 'warn' | 'combat' = 'info') => {
    setChatLog((prev) => [...prev.slice(-18), { id: Date.now() + Math.random(), text, tone }]);
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  // Load saved worlds & custom kits from IndexedDB on startup
  useEffect(() => {
    let alive = true;
    Promise.all([listWorlds(), loadKits()]).then(([wList, kList]) => {
      if (!alive) return;
      setWorlds(wList);
      setKits(kList);
    });
    return () => { alive = false; };
  }, []);

  // Keep body data-state synced for shell state machine
  useEffect(() => {
    if (screen === 'playing') {
      document.body.dataset.state = dead ? 'gameover' : paused || stationMode ? 'paused' : 'playing';
    } else {
      document.body.dataset.state = 'title';
    }
  }, [screen, paused, dead, stationMode]);

  // Ref wrappers so VoxelEngine mounts ONCE and never resets on React state changes
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const stationRef = useRef(stationMode);
  stationRef.current = stationMode;
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  const openPause = useCallback(() => {
    if (chatOpenRef.current) {
      setChatOpen(false);
      return;
    }
    if (stationRef.current) {
      setStationMode(null);
      engineRef.current?.setMode('playing');
      return;
    }
    setPaused((p) => {
      const next = !p;
      engineRef.current?.setMode(next ? 'paused' : 'playing');
      return next;
    });
  }, []);

  // Load the Three.js engine as a separate chunk so the launcher can render first.
  useEffect(() => {
    let disposed = false;
    const promise = import('./game/engine/VoxelEngine').then(({ VoxelEngine: Engine }) => {
      if (disposed || !mountRef.current) throw new Error('The game viewport is no longer available.');
      const engine = new Engine(mountRef.current, settings, {
        onHudUpdate: (snap) => setHud(snap),
        onInventoryChange: () => setInvTick((t) => t + 1),
        onInteractBlock: (kind, x, y, z) => {
          setActiveStationKey(`${x},${y},${z}`);
          setStationMode(kind);
          engine.setMode('paused');
        },
        onOpenTrade: () => {
          setStationMode('trade');
          engine.setMode('paused');
        },
        onPlayerDeath: () => setDead(true),
        onChatLog: (msg, tone) => pushChat(msg, tone),
        onAtlasReady: (urls) => setTileUrls(urls),
        onRequestPause: () => openPause(),
      });
      engineRef.current = engine;
      setEngineReady(true);
      return engine;
    });
    enginePromiseRef.current = promise;
    void promise.catch(() => {
      if (!disposed) setEngineLoadFailed(true);
    });
    return () => {
      disposed = true;
      engineRef.current?.dispose();
      engineRef.current = null;
      enginePromiseRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist & forward settings updates
  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  // Autosave singleplayer worlds periodically and when the tab is backgrounded.
  // The engine mutates the active world object, so save the current object directly.
  useEffect(() => {
    if (screen !== 'playing' || !activeWorld || selectedEvent) return;

    let saving = false;
    const saveCurrentWorld = async () => {
      if (saving) return;
      saving = true;
      try {
        await saveWorld(activeWorld);
      } finally {
        saving = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void saveCurrentWorld();
    }, 30_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') void saveCurrentWorld();
    };
    const handlePageHide = () => {
      void saveCurrentWorld();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [screen, activeWorld, selectedEvent]);

  // Furnace live smelting ticker
  useEffect(() => {
    if (screen !== 'playing' || !activeWorld || paused) return;
    const id = window.setInterval(() => {
      const keys = Object.keys(activeWorld.furnaces);
      if (keys.length === 0) return;
      let changed = false;
      for (const k of keys) {
        const prev = activeWorld.furnaces[k];
        if (!prev.input && prev.fuelLeft <= 0) continue;
        activeWorld.furnaces[k] = tickFurnace(prev, 0.25);
        changed = true;
      }
      for (const k of Object.keys(activeWorld.campfires ?? {})) {
        const prev = activeWorld.campfires?.[k];
        if (!prev?.slots.some((slot) => slot.input)) continue;
        activeWorld.campfires![k] = tickCampfire(prev, 0.25);
        changed = true;
      }
      if (changed) setInvTick((t) => t + 1);
    }, 250);
    return () => window.clearInterval(id);
  }, [screen, activeWorld, paused]);

  const enterWorld = useCallback(
    (world: SavedWorldData, smpEv: SmpEvent | null = null, smpCfg: SmpSessionConfig | null = null) => {
      setLoadingMsg(smpEv ? `Loading arena: ${smpEv.name}...` : `Loading world: ${world.settings.name}...`);
      setScreen('loading');
      setPaused(false);
      setDead(false);
      setStationMode(null);
      setChatOpen(false);
      setChatLog([]);
      setSelectedEvent(smpEv);
      setSmpSession(smpCfg);

      window.setTimeout(() => {
        const startWorld = async () => {
          try {
            while (!engineRef.current && !enginePromiseRef.current) {
              await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
            }
            const engine = engineRef.current ?? await enginePromiseRef.current!;
            setActiveWorld(world);
            engine.loadWorldSession(world, smpEv, smpCfg);
            setScreen('playing');
          } catch {
            setLoadingMsg('The 3D engine could not load. Reload the page and try again.');
            setScreen('launcher');
          }
        };
        void startWorld();
      }, 120);
    },
    []
  );

  const handleQuickPlay = useCallback(() => {
    if (worlds.length > 0) {
      enterWorld(worlds[0]);
    } else {
      const w = createSeededWorld('Frontier World', 'pine_brook_22', 'survival', 'normal');
      saveWorld(w).then(() => setWorlds((prev) => [w, ...prev]));
      enterWorld(w);
    }
  }, [worlds, enterWorld]);

  // ?autostart=1 support & Enter/Space start shortcut on launcher home
  const autostartDone = useRef(false);
  useEffect(() => {
    if (!autostartDone.current && window.location.search.includes('autostart=1') && engineReady) {
      autostartDone.current = true;
      handleQuickPlay();
    }
  }, [handleQuickPlay, engineReady]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (screen === 'launcher' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleQuickPlay();
        return;
      }
      if (screen !== 'playing' || dead) return;

      if (e.code === settings.keyBindings.inventory && !chatOpen) {
        e.preventDefault();
        if (stationMode) {
          setStationMode(null);
          engineRef.current?.setMode('playing');
        } else {
          setStationMode('inventory');
          engineRef.current?.setMode('paused');
        }
      } else if ((e.code === settings.keyBindings.chat || e.key === '/') && !stationMode && !paused) {
        e.preventDefault();
        setChatOpen(true);
      } else if (e.code === settings.keyBindings.drop && !stationMode && !chatOpen && activeWorld) {
        const slot = activeWorld.player.selectedSlot;
        const held = activeWorld.player.hotbar[slot];
        if (held) {
          activeWorld.player.hotbar[slot] = held.count <= 1 ? null : { ...held, count: held.count - 1 };
          setInvTick((t) => t + 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, dead, settings.keyBindings, stationMode, chatOpen, paused, activeWorld, handleQuickPlay]);

  const handleCreateWorld = async (
    name: string,
    seed: string,
    mode: GameMode,
    difficulty: Difficulty,
    opts: { structures: boolean; caves: boolean; flatWorld: boolean }
  ) => {
    const w = createSeededWorld(name, seed, mode, difficulty, opts);
    await saveWorld(w);
    setWorlds((prev) => [w, ...prev]);
    enterWorld(w);
  };

  const handleDeleteWorld = async (id: string) => {
    await deleteWorld(id);
    setWorlds((prev) => prev.filter((w) => w.settings.id !== id));
    flashNotice('World deleted.');
  };

  const handleRenameWorld = async (id: string, name: string) => {
    const target = worlds.find((w) => w.settings.id === id);
    if (!target) return;
    target.settings.name = name.trim() || target.settings.name;
    await saveWorld(target);
    setWorlds((prev) => [...prev]);
  };

  const handleSaveActiveWorld = async () => {
    if (!activeWorld || selectedEvent) return; // Don't overwrite SP saves with SMP arena state
    await saveWorld(activeWorld);
    setWorlds(await listWorlds());
    flashNotice('World saved to IndexedDB.');
  };

  const handleReturnToLauncher = async () => {
    if (activeWorld && !selectedEvent) {
      await saveWorld(activeWorld);
      setWorlds(await listWorlds());
    }
    setPaused(false);
    setDead(false);
    setStationMode(null);
    setSelectedEvent(null);
    setSmpSession(null);
    engineRef.current?.setMode('title');
    setScreen('launcher');
  };

  const handleLaunchSmp = (cfg: SmpSessionConfig) => {
    const ev = getSmpEvent(cfg.eventId);
    const chosenKit = kits.find((k) => k.id === cfg.kitId) || kits[0];
    const faction = ev.factions.find((f) => f.id === cfg.factionId) || ev.factions[0];
    const mode: GameMode = cfg.spectator ? 'spectator' : 'survival';
    const arenaWorld = createSeededWorld(ev.name, `smp_${ev.id}_seed`, mode, cfg.npcDifficulty);
    arenaWorld.player = createInitialPlayer(mode, faction.spawnOffset[0] + 0.5, 24.5, faction.spawnOffset[2] + 0.5);
    arenaWorld.player.faction = faction.id;
    arenaWorld.player.isFlying = cfg.spectator;
    arenaWorld.player.armor = { ...chosenKit.armor };
    chosenKit.items.slice(0, 9).forEach((it, idx) => {
      arenaWorld.player.hotbar[idx] = { ...it };
    });
    enterWorld(arenaWorld, ev, cfg);
  };

  const handleSubmitCommand = (raw: string) => {
    const res = executeCommand(raw, {
      isAdmin: true,
      playerName: settings.playerName || 'Builder',
      smpEvent: selectedEvent,
      smpSession,
      kits,
      aiCountsByFaction: engineRef.current?.getSmpAiCounts() || {},
    });
    pushChat(res.message, res.ok ? 'info' : 'warn');

    if (!res.action) return;
    switch (res.action.type) {
      case 'set_paused':
        engineRef.current?.setSmpPaused(res.action.paused);
        break;
      case 'set_team':
        engineRef.current?.setSmpTeam(res.action.factionId);
        break;
      case 'equip_kit':
        if (activeWorld) {
          activeWorld.player.hotbar = new Array(9).fill(null);
          res.action.kit.items.slice(0, 9).forEach((it, i) => {
            activeWorld.player.hotbar[i] = { ...it };
          });
          activeWorld.player.armor = { ...res.action.kit.armor };
          setInvTick((t) => t + 1);
        }
        break;
      case 'toggle_spectate':
        if (activeWorld) {
          const nextFly = !activeWorld.player.isFlying;
          activeWorld.player.isFlying = nextFly;
          activeWorld.settings.mode = nextFly ? 'spectator' : 'survival';
          if (smpSession) smpSession.spectator = nextFly;
        }
        break;
      case 'spawn':
        engineRef.current?.teleportToSpawn();
        break;
      case 'set_time':
        engineRef.current?.setWorldTime(res.action.time);
        break;
      case 'restart':
        engineRef.current?.restartSmpMatch();
        break;
      case 'end':
        handleReturnToLauncher();
        break;
    }
  };

  const handleSaveKit = async (kit: CustomKit) => {
    await saveKit(kit);
    setKits(await loadKits());
    flashNotice(`Saved kit "${kit.name}".`);
  };

  const handleDeleteKit = async (id: string) => {
    await deleteKit(id);
    setKits(await loadKits());
    flashNotice('Kit deleted.');
  };

  const navItems: { id: AppScreen; label: string; icon: React.ReactNode }[] = [
    { id: 'launcher', label: 'Play', icon: <Play className="w-4 h-4" /> },
    { id: 'singleplayer', label: 'Singleplayer', icon: <Globe className="w-4 h-4" /> },
    { id: 'multiplayer', label: 'Multiplayer', icon: <Users className="w-4 h-4" /> },
    { id: 'kits', label: 'Kit Editor', icon: <Shield className="w-4 h-4" /> },
    { id: 'skins', label: 'Skins', icon: <Palette className="w-4 h-4" /> },
    { id: 'packs', label: 'Resource Packs', icon: <Layers className="w-4 h-4" /> },
    { id: 'mods', label: 'Mods & API', icon: <Blocks className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="w-4 h-4" /> },
    { id: 'updates', label: 'Updates', icon: <Newspaper className="w-4 h-4" /> },
  ];

  const activeSkin = SKIN_PRESETS.find((s) => s.id === settings.selectedSkinId) || SKIN_PRESETS[0];

  // Get active station container state cleanly
  const activeFurnace: FurnaceState | null =
    activeWorld && activeStationKey
      ? activeWorld.furnaces[activeStationKey] || {
          input: null, fuel: null, output: null, progress: 0, fuelLeft: 0, fuelMax: 16,
          station: stationMode === 'smoker' || stationMode === 'blast_furnace' ? stationMode : 'furnace',
        }
      : null;
  const activeChest: (ItemStack | null)[] | null =
    activeWorld && activeStationKey
      ? activeWorld.chests[activeStationKey] || new Array(18).fill(null)
      : null;
  const activeCampfire: CampfireState | null =
    activeWorld && activeStationKey && stationMode === 'campfire'
      ? activeWorld.campfires?.[activeStationKey] || createCampfireState()
      : null;

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated WebGL Canvas Mount — NEVER re-renders on React HUD updates */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {/* Transient toast notice */}
      {notice && (
        <div className="fixed top-4 right-4 z-50 px-4 py-2 bg-[#1c261d] border border-[#5fa052] text-xs font-medium text-[#e8f0e6]">
          {notice}
        </div>
      )}
      {engineLoadFailed && (
        <div role="alert" className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-[#3b2422] border border-[#a75d50] text-xs font-medium text-[#f5ded8]">
          The 3D engine failed to load. Reload the page and try again.
        </div>
      )}

      {/* Loading Transition Screen */}
      {screen === 'loading' && (
        <div className="fixed inset-0 z-40 bg-[#111517] flex flex-col items-center justify-center gap-5">
          <UnstablecraftLogo />
          <div className="w-64 space-y-2">
            <div className="h-2 bg-[#23292e] border border-[#38424a]">
              <div className="h-full bg-[#5fa052] w-3/4 transition-all" />
            </div>
            <div className="text-xs text-center text-[#9aa5ac] font-mono-num">{loadingMsg}</div>
          </div>
        </div>
      )}

      {/* Launcher Shell (Home + Sub-panels over live animated 3D world) */}
      {screen !== 'playing' && screen !== 'loading' && (
        <div className="fixed inset-0 z-10 flex flex-col md:flex-row">
          {/* Mobile Header */}
          <div className="md:hidden flex items-center justify-between px-4 py-3 bg-[#121619]/92 border-b border-[#2c343a]">
            <UnstablecraftLogo />
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="uc-btn-secondary px-3 py-1.5 text-xs"
            >
              {mobileNavOpen ? 'Close' : 'Menu'}
            </button>
          </div>

          {/* Left Launcher Sidebar */}
          <aside
            className={`${
              mobileNavOpen ? 'flex' : 'hidden'
            } md:flex flex-col w-full md:w-64 shrink-0 bg-[#121619]/94 border-r border-[#2b3339] justify-between p-4 z-20`}
          >
            <div className="space-y-6">
              <div className="hidden md:block pt-1 px-1">
                <UnstablecraftLogo />
              </div>

              <nav className="space-y-0.5" aria-label="Launcher navigation">
                {navItems.map((item) => {
                  const active = screen === item.id || (item.id === 'multiplayer' && screen === 'smp_event');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setScreen(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2 text-sm text-left transition-colors ${
                        active
                          ? 'bg-[#212b22] text-[#f2efe9] font-semibold border border-[#4e7a45]'
                          : 'text-[#b5bec4] hover:bg-[#1c2226] hover:text-white border border-transparent'
                      }`}
                    >
                      <span className={active ? 'text-[#7ac26b]' : 'text-[#7f8a92]'}>{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Player Profile Footer */}
            <button
              type="button"
              onClick={() => {
                setScreen('profile');
                setMobileNavOpen(false);
              }}
              className="mt-4 pt-3 border-t border-[#262e34] flex items-center gap-3 text-left hover:opacity-90"
            >
              <div
                className="w-9 h-9 border border-[#3e4850] flex items-center justify-center shrink-0"
                style={{ backgroundColor: activeSkin.shirt }}
              >
                <User className="w-4 h-4 text-[#f0ede6]" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#f0ede6] truncate">{settings.playerName}</div>
                <div className="text-[11px] text-[#8f9aa1] truncate">{activeSkin.name}</div>
              </div>
            </button>
          </aside>

          {/* Right Viewport Content Area */}
          {screen === 'launcher' ? (
            <main className="flex-1 flex flex-col justify-end p-6 md:p-10 gap-3 pointer-events-none">
              <div className="max-w-md space-y-4 pointer-events-auto bg-[#111517]/84 border border-[#2f383e] p-6">
                <h1 className="font-display font-extrabold text-2xl md:text-3xl tracking-tight text-[#f4f1ea] leading-tight">
                  Build, survive, and clash across procedural voxel worlds.
                </h1>
                <p className="text-xs md:text-sm text-[#c2cbd1] leading-relaxed">
                  Explore biomes, gather ores, craft gear, trade with village NPCs, or enter UnstableSMP local event arenas with named factions and custom kits.
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    data-start="true"
                    onClick={handleQuickPlay}
                    className="uc-btn-primary px-5 py-2.5 text-sm font-bold flex items-center gap-2"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    {worlds.length > 0 ? 'Continue World' : 'Play Now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen('singleplayer')}
                    className="uc-btn-secondary px-4 py-2.5 text-sm font-semibold"
                  >
                    Select World
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen('multiplayer')}
                    className="uc-btn-secondary px-4 py-2.5 text-sm font-semibold"
                  >
                    UnstableSMP
                  </button>
                </div>
                <div className="pt-2.5 border-t border-[#283137] flex items-center justify-between text-[11px] text-[#9aa5ac]">
                  <span className="truncate pr-2">{LAUNCHER_NEWS[0].title}</span>
                  <button type="button" onClick={() => setScreen('updates')} className="text-[#7ec272] hover:underline whitespace-nowrap">
                    Read notes
                  </button>
                </div>
              </div>
              <div className="text-[11px] text-[#ebe6dc] bg-[#0f1315]/74 self-start px-3 py-1 pointer-events-auto">
                WASD Move · Space Jump · F Sword/Mace Quick Swap · Left-Click Break/Attack · Right-Click Place/Interact · E Inventory · T Commands
              </div>
            </main>
          ) : (
            <main className="flex-1 bg-[#111517]/95 overflow-y-auto uc-scroll p-6 md:p-10">
              <div className="max-w-5xl mx-auto">
                {screen === 'singleplayer' && (
                  <SingleplayerPanel
                    worlds={worlds}
                    onPlayWorld={(w) => enterWorld(w)}
                    onCreateWorld={handleCreateWorld}
                    onDeleteWorld={handleDeleteWorld}
                    onRenameWorld={handleRenameWorld}
                  />
                )}
                {screen === 'multiplayer' && (
                  <MultiplayerPanel
                    onSelectEvent={(ev) => {
                      setSelectedEvent(ev);
                      setScreen('smp_event');
                    }}
                    onOpenKits={() => setScreen('kits')}
                  />
                )}
                {screen === 'smp_event' && selectedEvent && (
                  <SmpEventLobby
                    event={selectedEvent}
                    kits={kits}
                    onBack={() => setScreen('multiplayer')}
                    onLaunch={handleLaunchSmp}
                    onOpenKits={() => setScreen('kits')}
                  />
                )}
                {screen === 'kits' && (
                  <KitEditorPanel
                    kits={kits}
                    tileUrls={tileUrls}
                    onSaveKit={handleSaveKit}
                    onDeleteKit={handleDeleteKit}
                  />
                )}
                {screen === 'skins' && (
                  <SkinsPanel
                    settings={settings}
                    onSelectSkin={(id) => handleSettingsChange({ ...settings, selectedSkinId: id })}
                  />
                )}
                {screen === 'packs' && (
                  <ResourcePacksPanel
                    settings={settings}
                    onSelectPack={(id) => handleSettingsChange({ ...settings, resourcePack: id })}
                  />
                )}
                {screen === 'mods' && (
                  <ModsPanel
                    settings={settings}
                    onToggleMod={(id) => {
                      const exists = settings.enabledMods.includes(id);
                      const next = exists
                        ? settings.enabledMods.filter((m) => m !== id)
                        : [...settings.enabledMods, id];
                      handleSettingsChange({ ...settings, enabledMods: next });
                    }}
                  />
                )}
                {screen === 'settings' && (
                  <SettingsPanel
                    settings={settings}
                    onChange={handleSettingsChange}
                    onBackupNotice={flashNotice}
                    onBackupRestored={async () => {
                      const [restoredWorlds, restoredKits] = await Promise.all([listWorlds(), loadKits()]);
                      setWorlds(restoredWorlds);
                      setKits(restoredKits);
                      handleSettingsChange(loadSettings());
                    }}
                  />
                )}
                {screen === 'profile' && (
                  <ProfilePanel
                    settings={settings}
                    worldsCount={worlds.length}
                    kitsCount={kits.length}
                    onChangeName={(n) => handleSettingsChange({ ...settings, playerName: n })}
                  />
                )}
                {screen === 'updates' && <UpdatesPanel />}
              </div>
            </main>
          )}
        </div>
      )}

      {/* Active Gameplay HUD */}
      {screen === 'playing' && activeWorld && !dead && (
        <GameHud
          hud={hud}
          hotbar={activeWorld.player.hotbar}
          tileUrls={tileUrls}
          settings={settings}
          chatLog={chatLog}
          chatOpen={chatOpen}
          onSetChatOpen={setChatOpen}
          onSubmitCommand={handleSubmitCommand}
          onSelectSlot={(s) => engineRef.current?.selectHotbarSlot(s)}
          onToggleInventory={() => {
            if (stationMode) {
              setStationMode(null);
              engineRef.current?.setMode('playing');
            } else {
              setStationMode('inventory');
              engineRef.current?.setMode('paused');
            }
          }}
          onPause={openPause}
          onToggleMute={() => handleSettingsChange({ ...settings, muted: !settings.muted })}
          onLockPointer={() => engineRef.current?.requestPointerLock()}
          onOpenTrade={() => {
            setStationMode('trade');
            engineRef.current?.setMode('paused');
          }}
          onMobileMove={(x, y) => engineRef.current?.setMobileInput(x, y)}
          onMobileSprint={(a) => engineRef.current?.setMobileSprint(a)}
          onMobileJump={() => engineRef.current?.triggerMobileJump()}
          onMobileLook={(dx, dy) => engineRef.current?.triggerMobileLook(dx, dy)}
          onMobileBreak={() => engineRef.current?.triggerMobileBreak()}
          onMobilePlace={() => engineRef.current?.triggerMobilePlace()}
        />
      )}

      {/* Inventory / Crafting / Furnace / Chest / Trade Modal */}
      {screen === 'playing' && activeWorld && stationMode && (
        <InventoryModal
          mode={stationMode}
          player={activeWorld.player}
          isCreative={activeWorld.settings.mode === 'creative'}
          tileUrls={tileUrls}
          furnace={activeFurnace}
          campfire={activeCampfire}
          chestSlots={activeChest}
          onUpdatePlayer={() => setInvTick((t) => t + 1)}
          onUpdateFurnace={(next) => {
            if (activeStationKey) {
              activeWorld.furnaces[activeStationKey] = next;
              setInvTick((t) => t + 1);
            }
          }}
          onUpdateCampfire={(next) => {
            if (activeStationKey) {
              activeWorld.campfires ??= {};
              activeWorld.campfires[activeStationKey] = next;
              setInvTick((t) => t + 1);
            }
          }}
          onUpdateChest={(next) => {
            if (activeStationKey) {
              activeWorld.chests[activeStationKey] = next;
              setInvTick((t) => t + 1);
            }
          }}
          onClose={() => {
            setStationMode(null);
            engineRef.current?.setMode('playing');
          }}
        />
      )}

      {/* Pause Menu Modal */}
      {screen === 'playing' && paused && !dead && (
        <div className="fixed inset-0 z-40 bg-black/62 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#181d20] border border-[#3d474f] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-xl text-[#f0ede6]">Paused</h2>
              <button type="button" onClick={openPause} aria-label="Resume" className="text-[#9aa5ac] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs font-mono-num text-[#9aa5ac]">
              {activeWorld?.settings.name} · {hud.loadedChunks} chunks · {hud.fps} FPS
            </div>
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  engineRef.current?.setMode('playing');
                }}
                className="w-full uc-btn-primary py-2.5 text-sm font-semibold"
              >
                Resume Game
              </button>
              {!selectedEvent && (
                <button
                  type="button"
                  onClick={handleSaveActiveWorld}
                  className="w-full uc-btn-secondary py-2.5 text-sm flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" /> Save World Now
                </button>
              )}
              {selectedEvent && (
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.restartSmpMatch();
                    setPaused(false);
                    engineRef.current?.setMode('playing');
                  }}
                  className="w-full uc-btn-secondary py-2.5 text-sm flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" /> Restart Arena
                </button>
              )}
              <button
                type="button"
                onClick={handleReturnToLauncher}
                className="w-full uc-btn-secondary py-2.5 text-sm text-[#e6c0b8]"
              >
                Save & Return to Launcher
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Death / Respawn Modal */}
      {screen === 'playing' && dead && (
        <div className="fixed inset-0 z-50 bg-[#2b1010]/78 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#181d20] border border-[#8f3b35] p-6 text-center space-y-5">
            <h2 className="font-display font-extrabold text-2xl text-[#f0dad7]">You Fell</h2>
            <div className="text-xs font-mono-num text-[#b5bec4]">
              Level {hud.level} · Coordinates {hud.x}, {hud.y}, {hud.z}
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setDead(false);
                  engineRef.current?.respawnPlayer();
                }}
                className="w-full uc-btn-primary py-2.5 text-sm font-semibold"
              >
                Respawn
              </button>
              <button
                type="button"
                onClick={handleReturnToLauncher}
                className="w-full uc-btn-secondary py-2.5 text-sm"
              >
                Return to Launcher
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
