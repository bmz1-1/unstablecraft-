import React, { useState } from 'react';
import { ArrowLeft, Plus, Server, Shield, Swords, Trash2, Users } from 'lucide-react';
import { ITEMS, ITEM_BY_KEY } from '../game/registry';
import { UNSTABLESMP_EVENTS } from '../game/smpData';
import { ArmorSlot, CustomKit, ItemStack, SmpEvent, SmpSessionConfig } from '../game/types';
import { ItemIcon } from './ItemIcon';

// ---------------------------------------------------------------------------
// Multiplayer Server List & 12-Event UnstableSMP Browser
// ---------------------------------------------------------------------------
export const MultiplayerPanel: React.FC<{
  onSelectEvent: (ev: SmpEvent) => void;
  onOpenKits: () => void;
}> = ({ onSelectEvent, onOpenKits }) => {
  const [selectedServer, setSelectedServer] = useState<'none' | 'unstablesmp'>('unstablesmp');

  return (
    <div className="space-y-5">
      <div className="border-b border-[#2c343a] pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Multiplayer & UnstableSMP</h2>
          <p className="text-sm text-[#9aa5ac]">
            Independent fan-inspired local event mode with [AI] faction squads. No paid server required.
          </p>
        </div>
        <button type="button" onClick={onOpenKits} className="uc-btn-secondary px-4 py-2 text-xs font-semibold flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5" /> Open Kit Editor
        </button>
      </div>

      {/* Honest Local Test Mode Notice */}
      <div className="bg-[#1e2226] border border-[#494233] px-4 py-2.5 text-xs text-[#dfd0ad]">
        Local Test Mode active: Online cross-player networking requires hosting a dedicated WebSocket backend (documented in final report). All teammates and opponents inside events are explicitly tagged <span className="font-mono-num">[AI]</span>.
      </div>

      {/* Pre-listed Server Row */}
      <button
        type="button"
        onClick={() => setSelectedServer('unstablesmp')}
        className={`w-full p-4 text-left border flex items-center justify-between gap-4 ${
          selectedServer === 'unstablesmp' ? 'bg-[#1d252b] border-[#5f8f54]' : 'bg-[#181d20] border-[#2f383e]'
        }`}
      >
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-[#2a2238] border border-[#5f4694] flex items-center justify-center">
            <Server className="w-6 h-6 text-[#a48ae0]" />
          </div>
          <div>
            <div className="font-display font-bold text-lg text-[#f0ede6] tracking-wide">UNSTABLESMP</div>
            <div className="text-xs text-[#9aa5ac]">12 event arenas · Named factions · Custom kits · Slash commands</div>
          </div>
        </div>
        <div className="text-xs font-mono-num text-[#8bc97d]">Local Test Mode</div>
      </button>

      {/* 12 Distinct Event Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {UNSTABLESMP_EVENTS.map((ev) => (
          <button
            key={ev.id}
            type="button"
            onClick={() => onSelectEvent(ev)}
            className="bg-[#181d20] border border-[#2f383e] hover:border-[#62707a] p-4 text-left flex flex-col gap-2.5 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium" style={{ color: ev.accent }}>
                {ev.category}
              </span>
              <span className="text-[11px] font-mono-num text-[#88949c]">
                Cap {ev.maxPlayers}
              </span>
            </div>
            <div className="font-display font-bold text-base text-[#f0ede6]">{ev.name}</div>
            <p className="text-xs text-[#aeb8bf] leading-relaxed flex-1">{ev.description}</p>
            <div className="pt-2 border-t border-[#262d32] flex items-center justify-between text-[11px] text-[#95a0a8]">
              <span>{ev.factions.map((f) => f.name).join(' vs ')}</span>
              <span className="text-[#80bf73] font-medium">Configure →</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// UnstableSMP Event Lobby (Faction Join, Main Character, Kit, NPC Settings)
// ---------------------------------------------------------------------------
export const SmpEventLobby: React.FC<{
  event: SmpEvent;
  kits: CustomKit[];
  onBack: () => void;
  onLaunch: (cfg: SmpSessionConfig) => void;
  onOpenKits: () => void;
}> = ({ event, kits, onBack, onLaunch, onOpenKits }) => {
  const [factionId, setFactionId] = useState(event.factions[0].id);
  const [characterId, setCharacterId] = useState<string | null>(null);
  const [kitId, setKitId] = useState(event.factions[0].defaultKitId || kits[0]?.id || 'kit_explorer');
  const [npcCount, setNpcCount] = useState(event.defaultNpcCount);
  const [npcDifficulty, setNpcDifficulty] = useState<SmpSessionConfig['npcDifficulty']>('normal');
  const [spectator, setSpectator] = useState(false);

  const selectedFaction = event.factions.find((f) => f.id === factionId) || event.factions[0];
  const availableChars = event.characters.filter((c) => c.factionId === factionId);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 border-b border-[#2c343a] pb-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="uc-btn-secondary w-9 h-9 flex items-center justify-center" aria-label="Back to events">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="font-display font-bold text-2xl text-[#f2efe9]">{event.name}</h2>
            <p className="text-xs text-[#9aa5ac]">{event.interpretationNote}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            onLaunch({
              eventId: event.id,
              factionId,
              characterId,
              kitId,
              npcCount,
              npcDifficulty,
              maxPlayers: event.maxPlayers,
              spectator,
              paused: false,
              votes: {},
              ready: true,
            })
          }
          className="uc-btn-primary px-5 py-2.5 text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
        >
          <Swords className="w-4 h-4" /> Enter Arena
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Named Faction Selection */}
        <div className="bg-[#181d20] border border-[#2f383e] p-5 space-y-3">
          <h3 className="font-display font-semibold text-sm text-[#e6e1d7] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#7ab86c]" /> Choose Your Faction
          </h3>
          <div className="space-y-2.5">
            {event.factions.map((f) => {
              const active = f.id === factionId;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFactionId(f.id);
                    setCharacterId(null);
                    setKitId(f.defaultKitId || kitId);
                  }}
                  className={`w-full p-3.5 text-left border flex items-center justify-between gap-3 ${
                    active ? 'bg-[#20272c] border-[#e8e2d5]' : 'bg-[#13171a] border-[#2d353b] hover:border-[#4e5b64]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-3.5 h-8 inline-block" style={{ backgroundColor: f.color }} />
                    <div>
                      <div className="font-display font-bold text-sm text-[#f0ede6]">Join {f.name}</div>
                      <div className="text-xs text-[#9aa5ac]">{f.tagline}</div>
                    </div>
                  </div>
                  {active && <span className="text-xs font-mono-num text-[#7ec272]">JOINED</span>}
                </button>
              );
            })}
          </div>

          {availableChars.length > 0 && (
            <div className="pt-3 border-t border-[#283036] space-y-2">
              <div className="text-xs font-medium text-[#b9c3c9]">Main Character Slot (optional)</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCharacterId(null)}
                  className={`px-3 py-1.5 text-xs border ${!characterId ? 'bg-[#243025] border-[#66ab59] text-white' : 'bg-[#13171a] border-[#303940] text-[#b8c2c8]'}`}
                >
                  Standard Fighter
                </button>
                {availableChars.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCharacterId(c.id);
                      setKitId(c.kitId);
                    }}
                    className={`px-3 py-1.5 text-xs border ${characterId === c.id ? 'bg-[#243025] border-[#66ab59] text-white' : 'bg-[#13171a] border-[#303940] text-[#b8c2c8]'}`}
                  >
                    {c.name} · {c.role}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Kit & AI Settings */}
        <div className="bg-[#181d20] border border-[#2f383e] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-sm text-[#e6e1d7]">Loadout & Local Match Rules</h3>
            <button type="button" onClick={onOpenKits} className="text-xs text-[#7ec272] hover:underline">
              Edit kits
            </button>
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-[#b8c2c8]">Selected Kit</span>
            <select value={kitId} onChange={(e) => setKitId(e.target.value)} className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white">
              {kits.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name} {k.isDefault ? '(Default)' : '(Custom)'}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#b8c2c8]">Active [AI] Fighters</span>
              <span className="font-mono-num text-[#f0ede6]">{npcCount}</span>
            </div>
            <input type="range" min={2} max={18} value={npcCount} onChange={(e) => setNpcCount(Number(e.target.value))} className="w-full accent-[#5fa052]" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#b8c2c8]">[AI] Difficulty</span>
            <select value={npcDifficulty} onChange={(e) => setNpcDifficulty(e.target.value as SmpSessionConfig['npcDifficulty'])} className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white">
              <option value="easy">Easy</option>
              <option value="normal">Normal</option>
              <option value="hard">Hard</option>
              <option value="expert">Expert</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-[#c7d0d6]">
            <input type="checkbox" checked={spectator} onChange={(e) => setSpectator(e.target.checked)} className="accent-[#5fa052]" />
            Enter as Spectator (Free Flight)
          </label>
          <div className="pt-2 border-t border-[#283036] space-y-1">
            <div className="text-[11px] font-medium text-[#c5ced4]">Event Rules</div>
            <ul className="text-[11px] text-[#9aa5ac] list-disc list-inside space-y-0.5">
              {event.rules.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </div>
          <div className="text-[11px] text-[#8d989f]">
            Spawning with <span className="text-[#f0ede6]">{selectedFaction.name}</span>. Commands active: /pause, /play, /team, /kit, /players, /spawn, /restart.
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Custom Kit Editor (Create, Edit, Equip Armor, Add/Remove Items, Save, Delete)
// ---------------------------------------------------------------------------
export const KitEditorPanel: React.FC<{
  kits: CustomKit[];
  tileUrls: Record<string, string>;
  onSaveKit: (kit: CustomKit) => void;
  onDeleteKit: (id: string) => void;
}> = ({ kits, tileUrls, onSaveKit, onDeleteKit }) => {
  const [editingId, setEditingId] = useState<string>(kits[0]?.id || 'new');
  const existing = kits.find((k) => k.id === editingId);

  const [name, setName] = useState(existing?.name || 'New Custom Kit');
  const [description, setDescription] = useState(existing?.description || 'Custom arena loadout.');
  const [items, setItems] = useState<ItemStack[]>(existing ? [...existing.items] : [{ key: 'iron_sword', count: 1 }]);
  const [armor, setArmor] = useState<Record<ArmorSlot, ItemStack | null>>(
    existing ? { ...existing.armor } : { helmet: null, chestplate: null, leggings: null, boots: null }
  );
  const [pickItem, setPickItem] = useState('diamond_sword');
  const [pickCount, setPickCount] = useState(1);

  const selectKit = (k: CustomKit) => {
    setEditingId(k.id);
    setName(k.name);
    setDescription(k.description);
    setItems([...k.items]);
    setArmor({ ...k.armor });
  };

  const startNew = () => {
    const id = `kit_${Date.now()}`;
    setEditingId(id);
    setName('Custom Arena Kit');
    setDescription('Tailored loadout.');
    setItems([{ key: 'diamond_sword', count: 1 }, { key: 'golden_apple', count: 2 }]);
    setArmor({ helmet: { key: 'iron_helmet', count: 1 }, chestplate: { key: 'diamond_chestplate', count: 1 }, leggings: null, boots: null });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveKit({
      id: editingId === 'new' ? `kit_${Date.now()}` : editingId,
      name: name.trim() || 'Unnamed Kit',
      description: description.trim(),
      items: items.slice(0, 9),
      armor,
      isDefault: false,
    });
  };

  const armorOptions = (slot: ArmorSlot) => ITEMS.filter((i) => i.armorSlot === slot);

  return (
    <div className="space-y-5">
      <div className="border-b border-[#2c343a] pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-[#f2efe9]">Kit Editor</h2>
          <p className="text-sm text-[#9aa5ac]">Create, save, and equip custom loadouts before any UnstableSMP event.</p>
        </div>
        <button type="button" onClick={startNew} className="uc-btn-primary px-4 py-2 text-xs font-semibold flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5" /> New Kit
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5">
        {/* Saved Kits List */}
        <div className="space-y-2">
          {kits.map((k) => (
            <div
              key={k.id}
              className={`border p-3 flex items-center justify-between gap-2 ${
                editingId === k.id ? 'bg-[#202921] border-[#66ab59]' : 'bg-[#181d20] border-[#2f383e]'
              }`}
            >
              <button type="button" onClick={() => selectKit(k)} className="text-left flex-1 min-w-0">
                <div className="text-sm font-semibold text-[#f0ede6] truncate">{k.name}</div>
                <div className="text-[11px] text-[#9aa5ac]">
                  {k.items.length} items · {k.isDefault ? 'Default' : 'Custom'}
                </div>
              </button>
              {!k.isDefault && (
                <button
                  type="button"
                  aria-label={`Delete kit ${k.name}`}
                  onClick={() => onDeleteKit(k.id)}
                  className="text-[#df7c72] hover:text-white p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Editor Form */}
        <form onSubmit={handleSave} className="bg-[#181d20] border border-[#2f383e] p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[#b8c2c8]">Kit Name</span>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#b8c2c8]">Description</span>
              <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 bg-[#111517] border border-[#3a444b] text-sm text-white" />
            </label>
          </div>

          {/* Armor Selectors */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(['helmet', 'chestplate', 'leggings', 'boots'] as ArmorSlot[]).map((slot) => (
              <label key={slot} className="block space-y-1">
                <span className="text-[11px] capitalize text-[#9aa5ac]">{slot}</span>
                <select
                  value={armor[slot]?.key || ''}
                  onChange={(e) =>
                    setArmor({
                      ...armor,
                      [slot]: e.target.value ? { key: e.target.value, count: 1 } : null,
                    })
                  }
                  className="w-full px-2 py-1.5 bg-[#111517] border border-[#3a444b] text-xs text-white"
                >
                  <option value="">None</option>
                  {armorOptions(slot).map((a) => (
                    <option key={a.key} value={a.key}>{a.name}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {/* Add Item Bar */}
          <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-[#283036]">
            <label className="flex-1 min-w-[180px] space-y-1 block">
              <span className="text-[11px] text-[#9aa5ac]">Add Hotbar Item (max 9 slots)</span>
              <select value={pickItem} onChange={(e) => setPickItem(e.target.value)} className="w-full px-2.5 py-1.5 bg-[#111517] border border-[#3a444b] text-xs text-white">
                {ITEMS.map((i) => <option key={i.key} value={i.key}>{i.name} ({i.category})</option>)}
              </select>
            </label>
            <label className="w-20 space-y-1 block">
              <span className="text-[11px] text-[#9aa5ac]">Qty</span>
              <input type="number" min={1} max={64} value={pickCount} onChange={(e) => setPickCount(Math.max(1, Math.min(64, Number(e.target.value))))} className="w-full px-2 py-1.5 bg-[#111517] border border-[#3a444b] text-xs font-mono-num text-white" />
            </label>
            <button
              type="button"
              disabled={items.length >= 9}
              onClick={() => setItems([...items, { key: pickItem, count: pickCount, durability: ITEM_BY_KEY[pickItem]?.durability }])}
              className="uc-btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
            >
              Add Item
            </button>
          </div>

          {/* Current Kit Slots */}
          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-1.5">
            {items.map((it, idx) => (
              <button
                key={`${it.key}-${idx}`}
                type="button"
                title={`Click to remove ${ITEM_BY_KEY[it.key]?.name}`}
                onClick={() => setItems(items.filter((_, i) => i !== idx))}
                className="uc-slot h-14 flex flex-col items-center justify-center relative hover:border-[#d6665c]"
              >
                <ItemIcon itemKey={it.key} tileUrls={tileUrls} size={24} />
                <span className="text-[9px] font-mono-num text-[#d8d4cc]">{it.count}</span>
              </button>
            ))}
          </div>

          <button type="submit" className="uc-btn-primary px-5 py-2 text-sm font-semibold">
            Save Kit
          </button>
        </form>
      </div>
    </div>
  );
};
