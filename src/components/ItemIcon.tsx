import React from 'react';
import { BLOCK_BY_ID, ITEM_BY_KEY } from '../game/registry';

interface ItemIconProps {
  itemKey: string;
  tileUrls: Record<string, string>;
  size?: number;
}

export const ItemIcon: React.FC<ItemIconProps> = ({ itemKey, tileUrls, size = 32 }) => {
  const def = ITEM_BY_KEY[itemKey];
  if (!def) return null;

  if (def.blockId) {
    const b = BLOCK_BY_ID[def.blockId];
    const url = b ? tileUrls[b.textures.side] || tileUrls[b.textures.top] : undefined;
    if (url) {
      return (
        <img
          src={url}
          alt={def.name}
          width={size}
          height={size}
          className="pixelated block pointer-events-none"
          style={{ width: size, height: size }}
        />
      );
    }
  }

  // Crisp custom voxel-styled SVG icons for tools, weapons, armor, food, potions, materials
  const col = def.color;
  if (def.toolKind === 'pickaxe') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M5 19 L14 10" stroke="#7a5634" strokeWidth="2.8" strokeLinecap="square" />
        <path d="M9 5 Q16 5 19 12 L16.5 13 Q14.5 8 9 7.5 Z" fill={col} stroke="#1a1f24" strokeWidth="1.2" />
      </svg>
    );
  }
  if (def.toolKind === 'axe') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M6 19 L15 7" stroke="#7a5634" strokeWidth="2.6" strokeLinecap="square" />
        <path d="M12 5 L19 7 L17 13 L11 10 Z" fill={col} stroke="#1a1f24" strokeWidth="1.2" />
      </svg>
    );
  }
  if (def.toolKind === 'sword') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M18 4 L19 6 L10 15 L8 13 Z" fill={col} stroke="#1a1f24" strokeWidth="1.1" />
        <path d="M6 12 L12 18" stroke="#694c31" strokeWidth="2.4" strokeLinecap="square" />
        <path d="M5 19 L8 16" stroke="#4f3723" strokeWidth="2.6" strokeLinecap="square" />
      </svg>
    );
  }
  if (def.toolKind === 'shovel' || def.toolKind === 'hoe') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M6 19 L15 10" stroke="#7a5634" strokeWidth="2.5" strokeLinecap="square" />
        <rect x="13" y="4" width="6" height="6" rx="1" fill={col} stroke="#1a1f24" strokeWidth="1.2" />
      </svg>
    );
  }
  if (def.toolKind === 'bow' || def.toolKind === 'fishing_rod') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M6 19 Q18 12 12 4" fill="none" stroke={col} strokeWidth="2.6" strokeLinecap="round" />
        <line x1="6" y1="19" x2="12" y2="4" stroke="#d8d4cc" strokeWidth="1.1" />
      </svg>
    );
  }
  if (def.armorSlot) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        {def.armorSlot === 'helmet' && (
          <path d="M5 11 V7 H19 V17 H15 V13 H9 V17 H5 Z" fill={col} stroke="#181c20" strokeWidth="1.3" />
        )}
        {def.armorSlot === 'chestplate' && (
          <path d="M4 6 H9 L12 9 L15 6 H20 V11 H17 V19 H7 V11 H4 Z" fill={col} stroke="#181c20" strokeWidth="1.3" />
        )}
        {def.armorSlot === 'leggings' && (
          <path d="M6 5 H18 V19 H13 V11 H11 V19 H6 Z" fill={col} stroke="#181c20" strokeWidth="1.3" />
        )}
        {def.armorSlot === 'boots' && (
          <path d="M5 8 H10 V14 H11 V18 H4 V14 H5 Z M14 8 H19 V14 H20 V18 H13 V14 H14 Z" fill={col} stroke="#181c20" strokeWidth="1.2" />
        )}
      </svg>
    );
  }
  if (def.category === 'food') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <rect x="4" y="8" width="16" height="10" rx="3" fill={col} stroke="#1b1714" strokeWidth="1.3" />
        <rect x="7" y="10" width="6" height="2" fill="rgba(255,255,255,0.28)" />
      </svg>
    );
  }
  if (def.category === 'potion') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <rect x="9" y="4" width="6" height="4" fill="#8f7250" stroke="#181c20" strokeWidth="1.1" />
        <path d="M8 8 H16 L18 14 V19 H6 V14 Z" fill={col} stroke="#181c20" strokeWidth="1.3" />
        <rect x="8" y="13" width="3" height="3" fill="rgba(255,255,255,0.35)" />
      </svg>
    );
  }
  if (def.category === 'spawn') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <ellipse cx="12" cy="13" rx="6" ry="7.5" fill={col} stroke="#181c20" strokeWidth="1.3" />
        <circle cx="10" cy="11" r="1.5" fill="#1e2429" />
        <circle cx="14.5" cy="14.5" r="1.2" fill="#1e2429" />
      </svg>
    );
  }
  if (itemKey === 'stick') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M5 19 L18 5" stroke="#68462b" strokeWidth="4" strokeLinecap="square" />
        <path d="M6 18 L18 6" stroke="#b18455" strokeWidth="1.6" strokeLinecap="square" />
      </svg>
    );
  }
  if (['iron_ingot', 'gold_ingot', 'copper_ingot', 'netherite_ingot', 'raw_iron', 'raw_gold', 'raw_copper'].includes(itemKey)) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M5 8 L9 4 H18 L21 8 L18 18 H6 Z" fill={col} stroke="#25292b" strokeWidth="1.4" />
        <path d="M9 5 H17 L19 8 H7 Z" fill="rgba(255,255,255,.34)" />
        <path d="M6 9 H20 L18 16 H7 Z" fill="rgba(0,0,0,.12)" />
      </svg>
    );
  }
  if (['diamond', 'emerald', 'amethyst_shard', 'quartz', 'lapis_lazuli'].includes(itemKey)) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M12 3 L19 8 L16 19 L8 19 L5 8 Z" fill={col} stroke="#20272a" strokeWidth="1.3" />
        <path d="M12 3 L12 18 L8 19 L5 8 Z" fill="rgba(255,255,255,.2)" />
        <path d="M12 3 L19 8 L12 10 Z" fill="rgba(255,255,255,.38)" />
      </svg>
    );
  }
  if (['wheat_seeds', 'beetroot_seeds', 'melon_seeds', 'pumpkin_seeds'].includes(itemKey)) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M6 7 L9 5 L11 8 L8 11 Z M14 5 L17 7 L15 11 L12 9 Z M5 14 L8 12 L11 16 L8 19 Z M14 13 L18 12 L19 16 L15 19 Z" fill={col} stroke="#283126" strokeWidth="1" />
      </svg>
    );
  }
  if (itemKey === 'bucket' || itemKey === 'water_bucket' || itemKey === 'lava_bucket') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M5 8 H19 L17 20 H7 Z" fill="#9aa5aa" stroke="#273137" strokeWidth="1.4" />
        <path d="M7 8 Q7 3 12 3 Q17 3 17 8" fill="none" stroke="#c5cdd0" strokeWidth="1.6" />
        {itemKey !== 'bucket' && <path d="M7 12 H17 L16 18 H8 Z" fill={itemKey === 'water_bucket' ? '#4b8fc1' : '#ed7131'} />}
      </svg>
    );
  }
  if (itemKey === 'paper' || itemKey === 'book') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
        <path d="M5 4 H17 L20 7 V20 H5 Z" fill={itemKey === 'book' ? '#8b5735' : '#eee7cf'} stroke="#292522" strokeWidth="1.3" />
        {itemKey === 'book' ? <path d="M8 5 V19 M10 8 H17 M10 11 H17 M10 14 H16" stroke="#e4d1a7" strokeWidth="1.2" /> : <path d="M8 9 H17 M8 12 H17 M8 15 H15" stroke="#b4aa92" strokeWidth="1" />}
      </svg>
    );
  }
  const itemTexture = tileUrls[`item_${itemKey}`];
  if (itemTexture) {
    return (
      <img
        src={itemTexture}
        alt={def.name}
        width={size}
        height={size}
        className="pixelated block pointer-events-none"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none">
      <polygon points="12,3 20,8 20,16 12,21 4,16 4,8" fill={col} stroke="#181c20" strokeWidth="1.3" />
      <polygon points="12,5 17,8.5 12,12 7,8.5" fill="rgba(255,255,255,0.22)" />
    </svg>
  );
};
