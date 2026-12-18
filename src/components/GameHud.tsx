import React, { useEffect, useRef, useState } from 'react';
import { Backpack, Compass, Pause, Shield, Volume2, VolumeX } from 'lucide-react';
import { getCommandSuggestions } from '../game/commands';
import { ITEM_BY_KEY } from '../game/registry';
import { GameSettings, ItemStack, PlayerHudSnapshot } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface ChatLine {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'combat';
}

interface GameHudProps {
  hud: PlayerHudSnapshot;
  hotbar: (ItemStack | null)[];
  tileUrls: Record<string, string>;
  settings: GameSettings;
  chatLog: ChatLine[];
  chatOpen: boolean;
  onSetChatOpen: (open: boolean) => void;
  onSubmitCommand: (raw: string) => void;
  onSelectSlot: (slot: number) => void;
  onToggleInventory: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onLockPointer: () => void;
  onOpenTrade: () => void;
  onMobileMove: (x: number, y: number) => void;
  onMobileSprint: (active: boolean) => void;
  onMobileJump: () => void;
  onMobileLook: (dx: number, dy: number) => void;
  onMobileBreak: () => void;
  onMobilePlace: () => void;
}

const HeartIcon: React.FC<{ state: 'full' | 'half' | 'empty' }> = ({ state }) => (
  <svg viewBox="0 0 12 12" className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0">
    <path
      d="M3 2 H5 V3 H7 V2 H9 V3 H10 V6 H9 V7 H8 V8 H7 V9 H5 V8 H4 V7 H3 V6 H2 V3 H3 Z"
      fill={state === 'empty' ? '#23282b' : '#b83c34'}
      stroke="#0f1315"
      strokeWidth="0.9"
    />
    {state === 'half' && (
      <rect x="6" y="2" width="4" height="8" fill="#23282b" opacity="0.85" />
    )}
    {state === 'full' && <rect x="3.5" y="3.2" width="1.5" height="1.5" fill="#f08982" />}
  </svg>
);

const HungerIcon: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg viewBox="0 0 12 12" className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0">
    <path
      d="M3 3 H8 V5 H9 V7 H7 V9 H4 V7 H3 Z"
      fill={filled ? '#c47b38' : '#23282b'}
      stroke="#0f1315"
      strokeWidth="0.9"
    />
    {filled && <rect x="4" y="4" width="2" height="1.5" fill="#ebba78" />}
  </svg>
);

function formatClock(ticks: number): string {
  const hrs = Math.floor(((ticks / 1000) + 6) % 24);
  const mins = Math.floor(((ticks % 1000) / 1000) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  hotbar,
  tileUrls,
  settings,
  chatLog,
  chatOpen,
  onSetChatOpen,
  onSubmitCommand,
  onSelectSlot,
  onToggleInventory,
  onPause,
  onToggleMute,
  onLockPointer,
  onOpenTrade,
  onMobileMove,
  onMobileSprint,
  onMobileJump,
  onMobileLook,
  onMobileBreak,
  onMobilePlace,
}) => {
  const [chatInput, setChatInput] = useState('');
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const stickRef = useRef<{ active: boolean; ox: number; oy: number }>({ active: false, ox: 0, oy: 0 });
  const lookRef = useRef<{ active: boolean; lx: number; ly: number }>({ active: false, lx: 0, ly: 0 });
  const [stickKnob, setStickKnob] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 860);
  }, []);

  useEffect(() => {
    if (chatOpen) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [chatOpen]);

  const showMobile =
    settings.mobileControls === 'on' || (settings.mobileControls === 'auto' && isTouchDevice);

  const suggestions = getCommandSuggestions(chatInput).slice(0, 5);
  const heldStack = hotbar[hud.selectedSlot];
  const heldName = heldStack ? ITEM_BY_KEY[heldStack.key]?.name : null;

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (chatInput.trim()) onSubmitCommand(chatInput.trim());
    setChatInput('');
    onSetChatOpen(false);
  };

  return (
    <div
      className="fixed inset-0 pointer-events-none z-20"
      style={{ fontSize: `${Math.round(14 * settings.uiScale)}px` }}
    >
      {/* Damage flash vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 110px rgba(186, 48, 40, ${Math.min(0.65, hud.damageFlash)})`,
          }}
        />
      )}

      {/* Top-left compact location & biome readout */}
      <div className="fixed top-3 left-3 px-2.5 py-1.5 bg-[#121619]/80 border border-[#2f383e] text-xs leading-snug">
        <div className="flex items-center gap-2 text-[#e8e3d9] font-medium">
          <Compass className="w-3.5 h-3.5 text-[#75b568]" />
          <span>{hud.biome}</span>
          <span className="text-[#69747c]">·</span>
          <span className="font-mono-num text-[#c5ced4]">{formatClock(hud.worldTime)}</span>
        </div>
        <div className="font-mono-num text-[11px] text-[#9aa5ac] mt-0.5">
          {hud.x}, {hud.y}, {hud.z} · {hud.mode === 'creative' ? 'Creative' : hud.mode === 'spectator' ? 'Spectator' : 'Survival'}
          {hud.isFlying ? ' · Flying' : ''}
        </div>
      </div>

      {/* UnstableSMP Faction Roster Banner (top-center) */}
      {hud.smpFactionCounts && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 bg-[#121619]/85 border border-[#3a444b] flex items-center gap-4 text-xs">
          {hud.smpPaused && (
            <span className="text-[#e3a844] font-semibold">PAUSED</span>
          )}
          {hud.smpFactionCounts.map((f) => (
            <div key={f.id} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: f.color }} />
              <span className="text-[#e6e1d7]">{f.name}</span>
              <span className="font-mono-num text-[#9ba5ac]">{f.count}</span>
            </div>
          ))}
        </div>
      )}

      {/* Top-right compact utility buttons */}
      <div className="fixed top-3 right-3 flex items-center gap-1.5 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Inventory"
          onClick={(e) => { e.currentTarget.blur(); onToggleInventory(); }}
          className="w-9 h-9 bg-[#151a1d]/85 border border-[#343d44] hover:border-[#6a767f] flex items-center justify-center text-[#e6e1d7]"
        >
          <Backpack className="w-4 h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
          onClick={(e) => { e.currentTarget.blur(); onToggleMute(); }}
          className="w-9 h-9 bg-[#151a1d]/85 border border-[#343d44] hover:border-[#6a767f] flex items-center justify-center text-[#e6e1d7]"
        >
          {settings.muted ? <VolumeX className="w-4 h-4 text-[#cf5d53]" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause Game"
          onClick={(e) => { e.currentTarget.blur(); onPause(); }}
          className="w-9 h-9 bg-[#151a1d]/85 border border-[#343d44] hover:border-[#6a767f] flex items-center justify-center text-[#e6e1d7]"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* Center Crosshair + Target Readout */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <line x1="12" y1="5" x2="12" y2="19" stroke="#f2efe9" strokeWidth="1.8" strokeOpacity="0.9" />
          <line x1="5" y1="12" x2="19" y2="12" stroke="#f2efe9" strokeWidth="1.8" strokeOpacity="0.9" />
          {hud.miningProgress > 0.02 && (
            <circle
              cx="12"
              cy="12"
              r="9"
              fill="none"
              stroke="#e3c059"
              strokeWidth="2.2"
              strokeDasharray={`${hud.miningProgress * 56.5} 56.5`}
              transform="rotate(-90 12 12)"
            />
          )}
        </svg>
      </div>

      {/* Target block / entity label just below top bar */}
      {(hud.targetEntityName || hud.targetBlockName) && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 px-2.5 py-0.5 bg-[#121619]/75 text-xs text-[#e8e3d9]">
          {hud.targetEntityName || hud.targetBlockName}
        </div>
      )}

      {/* Nearby villager trade prompt */}
      {hud.nearbyNpc && (
        <button
          type="button"
          onClick={onOpenTrade}
          className="fixed left-1/2 bottom-32 sm:bottom-36 -translate-x-1/2 pointer-events-auto px-3 py-1.5 bg-[#1d2529]/92 border border-[#b89242] text-xs text-[#f0e7cf] hover:bg-[#273238] whitespace-nowrap"
        >
          Trade with {hud.nearbyNpc.name} (Right-click)
        </button>
      )}

      {/* Click-to-capture cursor hint on desktop when not pointer locked */}
      {!showMobile && !hud.pointerLocked && !chatOpen && (
        <button
          type="button"
          onClick={onLockPointer}
          className="hidden sm:block fixed top-14 right-3 pointer-events-auto px-2.5 py-1 bg-[#121619]/70 border border-[#3e4a52] text-[10px] text-[#dce2e6] hover:text-white"
        >
          Click to lock cursor · Drag works too
        </button>
      )}

      {/* Chat & Command Log (bottom-left) */}
      <div className="fixed left-3 bottom-24 w-72 max-w-[85vw] flex flex-col gap-1">
        <div className="flex flex-col gap-0.5">
          {chatLog.slice(-5).map((line) => (
            <div
              key={line.id}
              className="px-2 py-0.5 bg-[#0f1315]/68 text-[11px] leading-snug"
              style={{
                color: line.tone === 'combat' ? '#eb947a' : line.tone === 'warn' ? '#e8c468' : '#e6e2da',
              }}
            >
              {line.text}
            </div>
          ))}
        </div>

        {chatOpen && (
          <div className="pointer-events-auto mt-1">
            {suggestions.length > 0 && (
              <div className="bg-[#151a1d]/95 border border-[#3a444b] mb-1 divide-y divide-[#252c31]">
                {suggestions.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setChatInput(`${s.name} `)}
                    className="w-full text-left px-2 py-1 text-[11px] hover:bg-[#232b30] flex justify-between gap-2"
                  >
                    <span className="font-mono-num text-[#8bc97d]">{s.usage}</span>
                    <span className="text-[#95a0a8] truncate">{s.description}</span>
                  </button>
                ))}
              </div>
            )}
            <form onSubmit={submitChat} className="flex">
              <input
                ref={inputRef}
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    onSetChatOpen(false);
                  }
                }}
                placeholder="Type message or /command..."
                className="flex-1 px-2.5 py-1.5 bg-[#0f1315]/95 border border-[#54636e] text-xs text-white focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-[#4f8f43] text-xs font-medium text-white border border-[#2b4f24]"
              >
                Send
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Bottom Center: Survival Bars + 9-Slot Hotbar */}
      <div className="fixed bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 sm:gap-1.5 max-w-[calc(100vw-8px)]">
        {heldName && (
          <div className="text-[11px] text-[#ebe6dc] bg-[#0f1315]/68 px-2 py-0.5">
            {heldName}
          </div>
        )}

        {hud.mode === 'survival' && (
          <div className="w-full flex items-center justify-between px-0.5 gap-2 sm:gap-4">
            {/* Health + Armor */}
            <div className="flex flex-col gap-0.5">
              {hud.armorPoints > 0 && (
                <div className="flex items-center gap-1 text-[10px] text-[#b9c6d1]">
                  <Shield className="w-3 h-3 text-[#7ea1c4]" />
                  <span className="font-mono-num">{hud.armorPoints}</span>
                </div>
              )}
              <div className="flex items-center gap-[1px] sm:gap-0.5" aria-label={`Health ${Math.round(hud.health)} of ${hud.maxHealth}`}>
                {Array.from({ length: 10 }).map((_, i) => {
                  const val = hud.health - i * 2;
                  return <HeartIcon key={i} state={val >= 2 ? 'full' : val >= 1 ? 'half' : 'empty'} />;
                })}
              </div>
            </div>

            {/* Hunger */}
            <div className="flex items-center gap-[1px] sm:gap-0.5" aria-label={`Hunger ${Math.round(hud.hunger)} of ${hud.maxHunger}`}>
              {Array.from({ length: 10 }).map((_, i) => (
                <HungerIcon key={i} filled={hud.hunger >= (10 - i) * 2 - 1} />
              ))}
            </div>
          </div>
        )}

        {/* XP Bar */}
        {hud.mode === 'survival' && (
          <div className="w-full h-1.5 bg-[#121619] border border-[#2d353a] relative">
            <div
              className="h-full bg-[#62b84f]"
              style={{ width: `${Math.min(100, (hud.xp / 30) * 100)}%` }}
            />
            {hud.level > 0 && (
              <span className="font-mono-num text-[10px] font-bold text-[#90e07d] absolute -top-3.5 left-1/2 -translate-x-1/2">
                {hud.level}
              </span>
            )}
          </div>
        )}

        {/* 9-Slot Hotbar */}
        <div className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 bg-[#101417]/82 border border-[#2f383e] pointer-events-auto">
          {hotbar.map((stack, idx) => {
            const active = idx === hud.selectedSlot;
            return (
              <button
                key={idx}
                type="button"
                aria-label={`Hotbar slot ${idx + 1}${stack ? `: ${ITEM_BY_KEY[stack.key]?.name}` : ''}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSlot(idx);
                }}
                className={`relative w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center ${
                  active ? 'uc-slot uc-slot-active' : 'uc-slot'
                }`}
              >
                <span className="absolute top-0.5 left-0.5 sm:left-1 text-[8px] sm:text-[9px] font-mono-num text-[#7c878f]">
                  {idx + 1}
                </span>
                {stack && <ItemIcon itemKey={stack.key} tileUrls={tileUrls} size={24} />}
                {stack && stack.count > 1 && (
                  <span className="absolute bottom-0 right-0.5 sm:bottom-0.5 sm:right-1 text-[9px] sm:text-[10px] font-mono-num font-bold text-[#f2efe9]">
                    {stack.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Dedicated Responsive Mobile Touch Controls */}
      {showMobile && (
        <>
          {/* Movement Joystick (Bottom-Left) */}
          <div
            className="fixed left-5 bottom-24 w-28 h-28 rounded-full bg-[#121619]/65 border border-[#4a565e] pointer-events-auto touch-none flex items-center justify-center"
            onTouchStart={(e) => {
              const t = e.touches[0];
              const rect = e.currentTarget.getBoundingClientRect();
              stickRef.current = { active: true, ox: rect.left + rect.width / 2, oy: rect.top + rect.height / 2 };
              e.stopPropagation();
            }}
            onTouchMove={(e) => {
              if (!stickRef.current.active) return;
              const t = e.touches[0];
              const dx = t.clientX - stickRef.current.ox;
              const dy = t.clientY - stickRef.current.oy;
              const maxR = 38;
              const len = Math.hypot(dx, dy);
              const clamped = Math.min(maxR, len);
              const nx = len > 0 ? (dx / len) * (clamped / maxR) : 0;
              const ny = len > 0 ? (dy / len) * (clamped / maxR) : 0;
              setStickKnob({ x: nx * maxR, y: ny * maxR });
              onMobileMove(nx, ny);
            }}
            onTouchEnd={() => {
              stickRef.current.active = false;
              setStickKnob({ x: 0, y: 0 });
              onMobileMove(0, 0);
            }}
          >
            <div
              className="w-11 h-11 rounded-full bg-[#e6e1d6]/75 border border-[#111517]"
              style={{ transform: `translate(${stickKnob.x}px, ${stickKnob.y}px)` }}
            />
          </div>

          {/* Look Pad (Upper Right Area) */}
          <div
            className="fixed right-0 top-16 w-1/2 h-1/2 pointer-events-auto touch-none"
            onTouchStart={(e) => {
              const t = e.touches[0];
              lookRef.current = { active: true, lx: t.clientX, ly: t.clientY };
            }}
            onTouchMove={(e) => {
              if (!lookRef.current.active) return;
              const t = e.touches[0];
              onMobileLook(t.clientX - lookRef.current.lx, t.clientY - lookRef.current.ly);
              lookRef.current.lx = t.clientX;
              lookRef.current.ly = t.clientY;
            }}
            onTouchEnd={() => {
              lookRef.current.active = false;
            }}
          />

          {/* Action Buttons (Bottom-Right) */}
          <div className="fixed right-4 bottom-24 grid grid-cols-2 gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={onMobileBreak}
              className="w-14 h-12 bg-[#8c3d37]/85 border border-[#cf766f] text-xs font-semibold text-white"
            >
              Break
            </button>
            <button
              type="button"
              onClick={onMobilePlace}
              className="w-14 h-12 bg-[#3d6c8f]/85 border border-[#77afd9] text-xs font-semibold text-white"
            >
              Place
            </button>
            <button
              type="button"
              onTouchStart={() => onMobileSprint(true)}
              onTouchEnd={() => onMobileSprint(false)}
              className="w-14 h-12 bg-[#2a3338]/85 border border-[#5a6973] text-xs font-semibold text-[#e6e2da]"
            >
              Sprint
            </button>
            <button
              type="button"
              onClick={onMobileJump}
              className="w-14 h-12 bg-[#4a8040]/85 border border-[#7ec272] text-xs font-semibold text-white"
            >
              Jump
            </button>
          </div>
        </>
      )}
    </div>
  );
};
