import React, { useRef, useState } from 'react';
import { Download, Play, Plus, Trash2, Upload } from 'lucide-react';
import {
  ITEM_CHECKLIST_SUMMARY,
  LAUNCHER_NEWS,
  MOD_CATALOG,
  RESOURCE_PACKS,
  SKIN_PRESETS,
} from '../game/registry';
import { exportBackupJson, importBackupJson } from '../game/storage';
import { Difficulty, GameMode, GameSettings, SavedWorldData } from '../game/types';
import { SkinPreview3D } from './SkinPreview3D';

// ---------------------------------------------------------------------------
// Singleplayer World Selection & Creation
// ---------------------------------------------------------------------------
export const SingleplayerPanel: React.FC<{
  worlds: SavedWorldData[];
  onPlayWorld: (w: SavedWorldData) => void;
  onCreateWorld: (name: string, seed: string, mode: GameMode, diff: Difficulty, opts: { structures: boolean; caves: boolean; flatWorld: boolean }) => void;
  onDeleteWorld: (id: string) => void;
  onRenameWorld: (id: string, name: string) => void;
}> = ({ worlds, onPlayWorld, onCreateWorld, onDeleteWorld, onRenameWorld }) => {
  const [creating, setCreating] = useState(worlds.length === 0);
  const [name, setName] = useState('New Frontier');
  const [seed, setSeed] = useState('');
  const [mode, setMode] = useState<GameMode>('survival');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [structures, setStructures] = useState(true);
  const [caves, setCaves] = useState(true);
  const [flatWorld, setFlatWorld] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateWorld(name, seed, mode, difficulty, { structures, caves, flatWorld });
    setCreating(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 border-b border-[#2c343a] pb-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Singleplayer Worlds</h2>
          <p className="text-sm text-[#9aa5ac]">Saved in your browser with IndexedDB and a localStorage fallback.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="uc-btn-primary px-4 py-2 text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'View Saved Worlds' : 'Create New World'}
        </button>
      </div>

      {creating ? (
        <form onSubmit={handleSubmit} className="bg-[#181d20] border border-[#313a41] p-5 space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#c5ced4]">World Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white focus:outline-none focus:border-[#5fa052]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#c5ced4]">World Seed (optional)</span>
              <input
                type="text"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder="Leave blank for random"
                className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm font-mono-num text-white focus:outline-none focus:border-[#5fa052]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#c5ced4]">Game Mode</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as GameMode)}
                className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white"
              >
                <option value="survival">Survival</option>
                <option value="creative">Creative</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#c5ced4]">Difficulty</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white"
              >
                <option value="peaceful">Peaceful</option>
                <option value="easy">Easy</option>
                <option value="normal">Normal</option>
                <option value="hard">Hard</option>
                <option value="expert">Expert</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-5 pt-1 text-sm text-[#c8d0d6]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={structures} onChange={(e) => setStructures(e.target.checked)} className="accent-[#5fa052]" />
              Generate Structures
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={caves} onChange={(e) => setCaves(e.target.checked)} className="accent-[#5fa052]" />
              Carve Caves & Ores
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={flatWorld} onChange={(e) => setFlatWorld(e.target.checked)} className="accent-[#5fa052]" />
              Flat Builder Terrain
            </label>
          </div>
          <div className="pt-2 flex gap-3">
            <button type="submit" className="uc-btn-primary px-5 py-2.5 text-sm font-semibold">
              Create & Play World
            </button>
            <button type="button" onClick={() => setCreating(false)} className="uc-btn-secondary px-4 py-2.5 text-sm">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2.5">
          {worlds.length === 0 ? (
            <div className="bg-[#181d20] border border-[#2f383e] p-8 text-center space-y-3">
              <p className="text-sm text-[#b9c3c9]">No saved worlds yet.</p>
              <button type="button" onClick={() => setCreating(true)} className="uc-btn-primary px-4 py-2 text-sm font-semibold">
                Create Your First World
              </button>
            </div>
          ) : (
            worlds.map((w) => (
              <div
                key={w.settings.id}
                className="bg-[#181d20] border border-[#2f383e] p-4 flex flex-wrap items-center justify-between gap-4 hover:border-[#4c5a64]"
              >
                <div className="min-w-0 flex-1">
                  {editingId === w.settings.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="px-2 py-1 bg-[#111517] border border-[#5fa052] text-sm text-white"
                      />
                      <button
                        type="button"
                        onClick={() => { onRenameWorld(w.settings.id, editName); setEditingId(null); }}
                        className="uc-btn-primary px-2.5 py-1 text-xs"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div className="font-display font-bold text-base text-[#f0ede6] truncate">
                      {w.settings.name}
                    </div>
                  )}
                  <div className="text-xs text-[#9aa5ac] mt-1 font-mono-num">
                    {w.settings.mode} · {w.settings.difficulty} · Seed {w.settings.seed} · Modified {Object.keys(w.modifications).length} blocks
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPlayWorld(w)}
                    className="uc-btn-primary px-4 py-2 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" /> Play
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditingId(w.settings.id); setEditName(w.settings.name); }}
                    className="uc-btn-secondary px-3 py-2 text-xs"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${w.settings.name}`}
                    onClick={() => onDeleteWorld(w.settings.id)}
                    className="uc-btn-secondary px-2.5 py-2 text-[#e07970] hover:border-[#b54e45]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Settings Panel (Graphics, Audio, Controls, Keybindings, Backup/Restore)
// ---------------------------------------------------------------------------
export const SettingsPanel: React.FC<{
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onBackupNotice: (msg: string) => void;
  onBackupRestored: () => Promise<void>;
}> = ({ settings, onChange, onBackupNotice, onBackupRestored }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rebinding, setRebinding] = useState<keyof GameSettings['keyBindings'] | null>(null);

  const set = <K extends keyof GameSettings>(k: K, v: GameSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  const handleExport = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `unstablecraft-backup-${Date.now()}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onBackupNotice('Backup JSON exported.');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importBackupJson(text);
      await onBackupRestored();
      const skipped = res.worldsSkipped + res.kitsSkipped;
      onBackupNotice(`Restored ${res.worldsImported} worlds and ${res.kitsImported} kits.${skipped ? ` Skipped ${skipped} invalid entries.` : ''}`);
    } catch (error) {
      onBackupNotice(error instanceof Error ? error.message : 'Could not restore backup.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="space-y-6"
      onKeyDown={(e) => {
        if (!rebinding) return;
        e.preventDefault();
        onChange({
          ...settings,
          keyBindings: { ...settings.keyBindings, [rebinding]: e.code },
        });
        setRebinding(null);
      }}
    >
      <div className="border-b border-[#2c343a] pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Settings</h2>
          <p className="text-sm text-[#9aa5ac]">Changes apply immediately and persist locally.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={handleExport} className="uc-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Export Backup
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="uc-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" /> Restore Backup
          </button>
          <input ref={fileRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#181d20] border border-[#2f383e] p-5 space-y-4">
          <h3 className="font-display font-semibold text-sm text-[#e6e1d7]">Display & Gameplay</h3>
          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#b8c2c8]">Field of View (FOV)</span>
              <span className="font-mono-num text-[#f0ede6]">{settings.fov}°</span>
            </div>
            <input type="range" min={55} max={100} value={settings.fov} onChange={(e) => set('fov', Number(e.target.value))} className="w-full accent-[#5fa052]" />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#b8c2c8]">Render Distance</span>
              <span className="font-mono-num text-[#f0ede6]">{settings.renderDistance} chunks</span>
            </div>
            <input type="range" min={2} max={6} value={settings.renderDistance} onChange={(e) => set('renderDistance', Number(e.target.value))} className="w-full accent-[#5fa052]" />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#b8c2c8]">Mouse Sensitivity</span>
              <span className="font-mono-num text-[#f0ede6]">{settings.sensitivity.toFixed(1)}×</span>
            </div>
            <input type="range" min={0.2} max={2.5} step={0.1} value={settings.sensitivity} onChange={(e) => set('sensitivity', Number(e.target.value))} className="w-full accent-[#5fa052]" />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#b8c2c8]">UI Scale</span>
              <span className="font-mono-num text-[#f0ede6]">{Math.round(settings.uiScale * 100)}%</span>
            </div>
            <input type="range" min={0.85} max={1.2} step={0.05} value={settings.uiScale} onChange={(e) => set('uiScale', Number(e.target.value))} className="w-full accent-[#5fa052]" />
          </label>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <label className="space-y-1 block">
              <span className="text-xs text-[#b8c2c8]">Graphics Quality</span>
              <select value={settings.graphics} onChange={(e) => set('graphics', e.target.value as GameSettings['graphics'])} className="w-full px-2.5 py-1.5 bg-[#111517] border border-[#3a444b] text-xs text-white">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs text-[#b8c2c8]">Mobile Controls</span>
              <select value={settings.mobileControls} onChange={(e) => set('mobileControls', e.target.value as GameSettings['mobileControls'])} className="w-full px-2.5 py-1.5 bg-[#111517] border border-[#3a444b] text-xs text-white">
                <option value="auto">Auto-detect</option>
                <option value="on">Always Show</option>
                <option value="off">Hidden</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-[#c7d0d6]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.particles} onChange={(e) => set('particles', e.target.checked)} className="accent-[#5fa052]" />
              Particles
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.shadows} onChange={(e) => set('shadows', e.target.checked)} className="accent-[#5fa052]" />
              Shadows (GPU)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.vsync} onChange={(e) => set('vsync', e.target.checked)} className="accent-[#5fa052]" />
              VSync Hint
            </label>
          </div>
          <button
            type="button"
            onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
            className="uc-btn-secondary px-3 py-1.5 text-xs"
          >
            Toggle Fullscreen
          </button>
        </div>

        <div className="space-y-5">
          <div className="bg-[#181d20] border border-[#2f383e] p-5 space-y-3">
            <h3 className="font-display font-semibold text-sm text-[#e6e1d7]">Audio</h3>
            <label className="block space-y-1">
              <div className="flex justify-between text-xs"><span className="text-[#b8c2c8]">Master Volume</span><span className="font-mono-num">{Math.round(settings.masterVolume * 100)}%</span></div>
              <input type="range" min={0} max={1} step={0.05} value={settings.masterVolume} onChange={(e) => set('masterVolume', Number(e.target.value))} className="w-full accent-[#5fa052]" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between text-xs"><span className="text-[#b8c2c8]">Sound Effects</span><span className="font-mono-num">{Math.round(settings.sfxVolume * 100)}%</span></div>
              <input type="range" min={0} max={1} step={0.05} value={settings.sfxVolume} onChange={(e) => set('sfxVolume', Number(e.target.value))} className="w-full accent-[#5fa052]" />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between text-xs"><span className="text-[#b8c2c8]">Ambient Music</span><span className="font-mono-num">{Math.round(settings.musicVolume * 100)}%</span></div>
              <input type="range" min={0} max={1} step={0.05} value={settings.musicVolume} onChange={(e) => set('musicVolume', Number(e.target.value))} className="w-full accent-[#5fa052]" />
            </label>
          </div>

          <div className="bg-[#181d20] border border-[#2f383e] p-5 space-y-3">
            <h3 className="font-display font-semibold text-sm text-[#e6e1d7]">
              Key Bindings {rebinding ? `— Press key for ${rebinding}...` : ''}
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {(Object.keys(settings.keyBindings) as (keyof GameSettings['keyBindings'])[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRebinding(k)}
                  className={`flex items-center justify-between px-2.5 py-1.5 border ${
                    rebinding === k ? 'bg-[#2a3827] border-[#75b568]' : 'bg-[#121619] border-[#303940] hover:border-[#53626c]'
                  }`}
                >
                  <span className="capitalize text-[#b8c2c8]">{k}</span>
                  <span className="font-mono-num text-[#f0ede6]">{settings.keyBindings[k].replace('Key', '')}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Skins, Resource Packs, Mods (+ Checklist), Profile, Updates
// ---------------------------------------------------------------------------
export const SkinsPanel: React.FC<{
  settings: GameSettings;
  onSelectSkin: (id: string) => void;
}> = ({ settings, onSelectSkin }) => {
  const active = SKIN_PRESETS.find((s) => s.id === settings.selectedSkinId) || SKIN_PRESETS[0];
  return (
    <div className="space-y-5">
      <div className="border-b border-[#2c343a] pb-4">
        <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Character Skins</h2>
        <p className="text-sm text-[#9aa5ac]">Original voxel outfits for your player profile and faction matches.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6">
        <div className="bg-[#181d20] border border-[#2f383e] p-5 text-center space-y-2">
          <SkinPreview3D skin={active} size={140} />
          <div className="font-display font-bold text-base text-[#f0ede6]">{active.name}</div>
          <div className="text-xs text-[#9aa5ac]">{active.description}</div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SKIN_PRESETS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectSkin(s.id)}
              className={`p-4 text-left border transition-colors ${
                s.id === active.id
                  ? 'bg-[#202b22] border-[#66ab59]'
                  : 'bg-[#181d20] border-[#2f383e] hover:border-[#53616b]'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="w-4 h-4 inline-block border border-black/40" style={{ backgroundColor: s.shirt }} />
                <span className="w-4 h-4 inline-block border border-black/40" style={{ backgroundColor: s.accent }} />
                <span className="w-4 h-4 inline-block border border-black/40" style={{ backgroundColor: s.pants }} />
              </div>
              <div className="font-medium text-sm text-[#f0ede6]">{s.name}</div>
              <div className="text-xs text-[#9aa5ac] mt-0.5">{s.description}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ResourcePacksPanel: React.FC<{
  settings: GameSettings;
  onSelectPack: (id: GameSettings['resourcePack']) => void;
}> = ({ settings, onSelectPack }) => (
  <div className="space-y-5">
    <div className="border-b border-[#2c343a] pb-4">
      <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Resource Packs</h2>
      <p className="text-sm text-[#9aa5ac]">Regenerates the live 16×16 procedural pixel-art atlas across all chunks immediately.</p>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {RESOURCE_PACKS.map((p) => {
        const active = settings.resourcePack === p.id;
        return (
          <div key={p.id} className={`p-5 border flex flex-col gap-4 ${active ? 'bg-[#1e2720] border-[#66ab59]' : 'bg-[#181d20] border-[#2f383e]'}`}>
            <div className="flex gap-1">
              {p.swatches.map((hex) => (
                <div key={hex} className="h-8 flex-1 border border-black/30" style={{ backgroundColor: hex }} />
              ))}
            </div>
            <div className="flex-1">
              <div className="font-display font-bold text-base text-[#f0ede6]">{p.name}</div>
              <div className="text-[11px] text-[#8f9aa1] mt-0.5">{p.resolution} · {p.author}</div>
              <p className="text-xs text-[#b5bfc6] mt-2 leading-relaxed">{p.description}</p>
            </div>
            <button
              type="button"
              onClick={() => onSelectPack(p.id)}
              className={active ? 'uc-btn-primary py-2 text-xs font-semibold' : 'uc-btn-secondary py-2 text-xs'}
            >
              {active ? 'Active Pack' : 'Activate Pack'}
            </button>
          </div>
        );
      })}
    </div>
  </div>
);

export const ModsPanel: React.FC<{
  settings: GameSettings;
  onToggleMod: (id: string) => void;
}> = ({ settings, onToggleMod }) => (
  <div className="space-y-6">
    <div className="border-b border-[#2c343a] pb-4">
      <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Mods & Extension API</h2>
      <p className="text-sm text-[#9aa5ac]">
        Safe built-in extension hooks (UC-API 1.0). Arbitrary third-party code execution is intentionally disabled in the browser.
      </p>
    </div>

    <div className="space-y-3">
      {MOD_CATALOG.map((m) => {
        const enabled = settings.enabledMods.includes(m.id);
        return (
          <div key={m.id} className="bg-[#181d20] border border-[#2f383e] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 flex-1 min-w-[240px]">
              <div className="font-display font-semibold text-base text-[#f0ede6]">
                {m.name} <span className="text-xs font-mono-num text-[#8d989f] font-normal">v{m.version} · {m.apiLevel}</span>
              </div>
              <p className="text-xs text-[#b3bcc2]">{m.description}</p>
              <div className="text-[11px] text-[#7ea677]">{m.effectNote}</div>
            </div>
            <button
              type="button"
              onClick={() => onToggleMod(m.id)}
              className={enabled ? 'uc-btn-primary px-4 py-2 text-xs font-semibold' : 'uc-btn-secondary px-4 py-2 text-xs'}
            >
              {enabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        );
      })}
    </div>

    {/* Honest Registry Status Checklist */}
    <div className="bg-[#181d20] border border-[#2f383e] p-5 space-y-4">
      <h3 className="font-display font-bold text-base text-[#f0ede6]">Honest Content & Registry Checklist</h3>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="space-y-1.5">
          <div className="font-semibold text-[#77bd6a]">Complete in v0.9.2</div>
          <ul className="space-y-1 text-[#b8c2c8] list-disc list-inside">
            {ITEM_CHECKLIST_SUMMARY.complete.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
        <div className="space-y-1.5">
          <div className="font-semibold text-[#d9a448]">Partial</div>
          <ul className="space-y-1 text-[#b8c2c8] list-disc list-inside">
            {ITEM_CHECKLIST_SUMMARY.partial.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
        <div className="space-y-1.5">
          <div className="font-semibold text-[#c97169]">Not Yet Implemented</div>
          <ul className="space-y-1 text-[#b8c2c8] list-disc list-inside">
            {ITEM_CHECKLIST_SUMMARY.missing.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
      </div>
    </div>
  </div>
);

export const ProfilePanel: React.FC<{
  settings: GameSettings;
  worldsCount: number;
  kitsCount: number;
  onChangeName: (name: string) => void;
}> = ({ settings, worldsCount, kitsCount, onChangeName }) => {
  const skin = SKIN_PRESETS.find((s) => s.id === settings.selectedSkinId) || SKIN_PRESETS[0];
  return (
    <div className="space-y-5">
      <div className="border-b border-[#2c343a] pb-4">
        <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Player Profile</h2>
        <p className="text-sm text-[#9aa5ac]">Offline local profile — no paid account or login required.</p>
      </div>
      <div className="bg-[#181d20] border border-[#2f383e] p-6 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6 items-center">
        <SkinPreview3D skin={skin} size={130} />
        <div className="space-y-4">
          <label className="block space-y-1.5 max-w-sm">
            <span className="text-xs font-medium text-[#b9c3c9]">Display Name</span>
            <input
              type="text"
              maxLength={24}
              value={settings.playerName}
              onChange={(e) => onChangeName(e.target.value)}
              className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white focus:outline-none focus:border-[#5fa052]"
            />
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2">
            <div>
              <div className="text-xs text-[#8f9aa1]">Saved Worlds</div>
              <div className="font-mono-num text-xl font-bold text-[#f0ede6]">{worldsCount}</div>
            </div>
            <div>
              <div className="text-xs text-[#8f9aa1]">Custom Kits</div>
              <div className="font-mono-num text-xl font-bold text-[#f0ede6]">{kitsCount}</div>
            </div>
            <div>
              <div className="text-xs text-[#8f9aa1]">Active Pack</div>
              <div className="text-sm font-semibold text-[#7ec272] mt-1">{settings.resourcePack}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const UpdatesPanel: React.FC = () => (
  <div className="space-y-5">
    <div className="border-b border-[#2c343a] pb-4">
      <h2 className="font-display font-bold text-2xl text-[#f2efe9]">News & Updates</h2>
      <p className="text-sm text-[#9aa5ac]">Unstablecraft Version 0.9.2 release notes and development log.</p>
    </div>
    <div className="space-y-3">
      {LAUNCHER_NEWS.map((n) => (
        <article key={n.id} className="bg-[#181d20] border border-[#2f383e] p-5 space-y-1.5">
          <div className="text-xs font-mono-num text-[#7ec272]">{n.date}</div>
          <h3 className="font-display font-bold text-lg text-[#f0ede6]">{n.title}</h3>
          <p className="text-sm text-[#b7c0c7] leading-relaxed max-w-3xl">{n.summary}</p>
        </article>
      ))}
    </div>
  </div>
);
