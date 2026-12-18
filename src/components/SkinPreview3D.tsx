import React from 'react';
import { SkinPreset } from '../game/types';

// Crisp stylized voxel avatar rendered with SVG (zero extra WebGL context overhead)
export const SkinPreview3D: React.FC<{ skin: SkinPreset; size?: number }> = ({ skin, size = 180 }) => {
  return (
    <svg
      viewBox="0 0 120 156"
      width={size}
      height={Math.round(size * 1.3)}
      aria-label={`${skin.name} character preview`}
      className="mx-auto block"
    >
      {/* Ground contact shadow */}
      <ellipse cx="60" cy="144" rx="34" ry="7" fill="rgba(0,0,0,0.42)" />
      {/* Legs */}
      <rect x="42" y="98" width="17" height="36" fill={skin.pants} stroke="#15191d" strokeWidth="2" />
      <rect x="61" y="98" width="17" height="36" fill={skin.pants} stroke="#15191d" strokeWidth="2" />
      {/* Boots */}
      <rect x="42" y="126" width="17" height="12" fill={skin.boots} stroke="#15191d" strokeWidth="2" />
      <rect x="61" y="126" width="17" height="12" fill={skin.boots} stroke="#15191d" strokeWidth="2" />
      {/* Torso */}
      <rect x="40" y="54" width="40" height="44" fill={skin.shirt} stroke="#15191d" strokeWidth="2" />
      {/* Cloak/belt accent */}
      <rect x="40" y="84" width="40" height="6" fill={skin.accent} />
      <rect x="56" y="54" width="8" height="30" fill="rgba(0,0,0,0.18)" />
      {/* Arms */}
      <rect x="23" y="54" width="16" height="40" fill={skin.shirt} stroke="#15191d" strokeWidth="2" />
      <rect x="23" y="82" width="16" height="12" fill={skin.skin} stroke="#15191d" strokeWidth="2" />
      <rect x="81" y="54" width="16" height="40" fill={skin.shirt} stroke="#15191d" strokeWidth="2" />
      <rect x="81" y="82" width="16" height="12" fill={skin.skin} stroke="#15191d" strokeWidth="2" />
      {/* Head */}
      <rect x="41" y="16" width="38" height="37" fill={skin.skin} stroke="#15191d" strokeWidth="2" />
      {/* Hair */}
      <rect x="41" y="16" width="38" height="11" fill={skin.hair} />
      <rect x="41" y="25" width="7" height="8" fill={skin.hair} />
      <rect x="72" y="25" width="7" height="8" fill={skin.hair} />
      {/* Eyes */}
      <rect x="48" y="34" width="6" height="5" fill="#181c20" />
      <rect x="66" y="34" width="6" height="5" fill="#181c20" />
      <rect x="50" y="35" width="2" height="2" fill="#f0ede6" />
      <rect x="68" y="35" width="2" height="2" fill="#f0ede6" />
    </svg>
  );
};
