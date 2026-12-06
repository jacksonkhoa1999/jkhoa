import type { CompanionSpecies, EggTier } from '../types';

interface CompanionSvgProps {
  species: CompanionSpecies;
  stage: 1 | 2 | 3;
  accessory?: string | null;
  shiny?: boolean;
  size?: number;
  className?: string;
}

export function CompanionSvg({
  species,
  stage,
  accessory = null,
  shiny = false,
  size = 140,
  className = '',
}: CompanionSvgProps) {
  const palette = {
    hoalan: {
      body: shiny ? '#F59E0B' : '#EA580C',
      belly: shiny ? '#FEF3C7' : '#FFEDD5',
      mane: shiny ? '#FDE047' : '#FB923C',
      accent: '#B91C1C',
      glow: '#FDBA74',
    },
    thuyquy: {
      body: shiny ? '#06B6D4' : '#0284C7',
      belly: '#E0F2FE',
      mane: shiny ? '#67E8F9' : '#0EA5E9',
      accent: '#0369A1',
      glow: '#7DD3FC',
    },
    mochac: {
      body: shiny ? '#10B981' : '#16A34A',
      belly: '#DCFCE7',
      mane: shiny ? '#A7F3D0' : '#4ADE80',
      accent: '#15803D',
      glow: '#86EFAC',
    },
    kimmieu: {
      body: shiny ? '#EAB308' : '#D97706',
      belly: '#FEF9C3',
      mane: shiny ? '#FEF08A' : '#FBBF24',
      accent: '#92400E',
      glow: '#FDE68A',
    },
  }[species];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 160 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={`Linh thú ${species} bậc ${stage}`}
    >
      {/* Stage 3 radiant halo */}
      {stage === 3 && (
        <g opacity="0.55">
          <circle cx="80" cy="84" r="62" stroke={palette.glow} strokeWidth="2" strokeDasharray="6 6" />
          <circle cx="80" cy="84" r="52" fill={palette.glow} opacity="0.18" />
        </g>
      )}
      {shiny && (
        <g fill="#FACC15">
          <path d="M24 34 L27 40 L33 43 L27 46 L24 52 L21 46 L15 43 L21 40 Z" />
          <path d="M134 26 L136 31 L141 33 L136 35 L134 40 L132 35 L127 33 L132 31 Z" />
        </g>
      )}

      {/* Ground shadow */}
      <ellipse cx="80" cy="144" rx="38" ry="8" fill="#0F172A" opacity="0.12" />

      {/* Species-specific silhouette */}
      {species === 'hoalan' && (
        <g>
          {/* Tail flame */}
          <path
            d={stage >= 2 ? 'M116 112 C136 106 142 82 132 68 C130 82 118 86 114 96 Z' : 'M112 114 C128 110 132 96 126 86 C122 96 114 98 110 106 Z'}
            fill={palette.mane}
          />
          {/* Body */}
          <ellipse cx="80" cy="106" rx={stage === 1 ? 30 : 34} ry={stage === 1 ? 26 : 30} fill={palette.body} />
          <ellipse cx="80" cy="112" rx="20" ry="18" fill={palette.belly} />
          {/* Mane / Collar */}
          {stage >= 2 && (
            <path
              d="M46 86 Q56 72 68 82 Q80 68 92 82 Q104 72 114 86 Q98 98 80 96 Q62 98 46 86 Z"
              fill={palette.mane}
            />
          )}
          {/* Head */}
          <circle cx="80" cy="68" r={stage === 1 ? 26 : 28} fill={palette.body} />
          {/* Horns / Ears */}
          <path d="M56 50 L48 32 L66 44 Z" fill={palette.mane} />
          <path d="M104 50 L112 32 L94 44 Z" fill={palette.mane} />
          {stage === 3 && (
            <path d="M80 28 L86 44 L74 44 Z" fill="#FDE047" />
          )}
          {/* Paws */}
          <ellipse cx="62" cy="132" rx="10" ry="7" fill={palette.accent} />
          <ellipse cx="98" cy="132" rx="10" ry="7" fill={palette.accent} />
        </g>
      )}

      {species === 'thuyquy' && (
        <g>
          {/* Shell behind */}
          <ellipse cx="80" cy="102" rx={stage >= 2 ? 44 : 38} ry={stage >= 2 ? 32 : 28} fill={palette.accent} />
          <ellipse cx="80" cy="100" rx={stage >= 2 ? 34 : 28} ry={stage >= 2 ? 23 : 20} fill={palette.mane} />
          <path d="M58 98 L80 86 L102 98 L94 114 L66 114 Z" stroke={palette.belly} strokeWidth="2.5" fill="none" />
          {/* Flippers */}
          <ellipse cx="44" cy="118" rx="12" ry="7" transform="rotate(-18 44 118)" fill={palette.body} />
          <ellipse cx="116" cy="118" rx="12" ry="7" transform="rotate(18 116 118)" fill={palette.body} />
          {/* Head */}
          <circle cx="80" cy="66" r="26" fill={palette.body} />
          <ellipse cx="80" cy="74" rx="18" ry="12" fill={palette.belly} opacity="0.85" />
          {stage >= 2 && (
            <path d="M58 46 Q80 34 102 46 Q88 54 80 50 Q72 54 58 46 Z" fill={palette.glow} />
          )}
          {stage === 3 && (
            <circle cx="80" cy="36" r="6" fill="#FDE047" />
          )}
        </g>
      )}

      {species === 'mochac' && (
        <g>
          {/* Wings */}
          <path
            d={stage >= 2 ? 'M46 102 C20 82 18 62 36 58 C46 72 54 80 58 92 Z' : 'M52 104 C34 94 34 78 46 76 C52 84 56 90 58 98 Z'}
            fill={palette.mane}
          />
          <path
            d={stage >= 2 ? 'M114 102 C140 82 142 62 124 58 C114 72 106 80 102 92 Z' : 'M108 104 C126 94 126 78 114 76 C108 84 104 90 102 98 Z'}
            fill={palette.mane}
          />
          {/* Body */}
          <ellipse cx="80" cy="108" rx="28" ry="26" fill={palette.body} />
          <ellipse cx="80" cy="112" rx="18" ry="18" fill={palette.belly} />
          {/* Head */}
          <circle cx="80" cy="68" r="25" fill={palette.body} />
          {/* Leaf crest */}
          <path d="M80 44 C72 28 84 22 92 34 C86 38 84 42 80 44 Z" fill={palette.mane} />
          {stage === 3 && <path d="M80 44 C88 26 74 18 66 32 C74 36 76 40 80 44 Z" fill="#FDE047" />}
          {/* Feet */}
          <path d="M68 134 L62 142 M68 134 L72 142" stroke="#D97706" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M92 134 L88 142 M92 134 L98 142" stroke="#D97706" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}

      {species === 'kimmieu' && (
        <g>
          {/* Tail */}
          <path
            d="M110 118 C134 118 140 94 126 84 C118 80 120 92 124 96"
            stroke={palette.body}
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
          {/* Body */}
          <ellipse cx="80" cy="108" rx="28" ry="26" fill={palette.body} />
          <ellipse cx="80" cy="113" rx="18" ry="16" fill={palette.belly} />
          {/* Cat Ears */}
          <path d="M56 54 L50 32 L72 46 Z" fill={palette.body} />
          <path d="M58 50 L54 37 L67 46 Z" fill="#FCA5A5" />
          <path d="M104 54 L110 32 L88 46 Z" fill={palette.body} />
          <path d="M102 50 L106 37 L93 46 Z" fill="#FCA5A5" />
          {/* Head */}
          <circle cx="80" cy="68" r="27" fill={palette.body} />
          {/* Whiskers */}
          <path d="M44 70 L56 72 M45 78 L56 76" stroke={palette.accent} strokeWidth="2" strokeLinecap="round" />
          <path d="M116 70 L104 72 M115 78 L104 76" stroke={palette.accent} strokeWidth="2" strokeLinecap="round" />
          {/* Forehead star on stage >= 2 */}
          {stage >= 2 && (
            <circle cx="80" cy="52" r={stage === 3 ? 5 : 3.5} fill="#FEF08A" />
          )}
          {/* Paws */}
          <ellipse cx="64" cy="133" rx="9" ry="6" fill={palette.belly} />
          <ellipse cx="96" cy="133" rx="9" ry="6" fill={palette.belly} />
        </g>
      )}

      {/* Expressive Face */}
      <g>
        <circle cx="69" cy="66" r="4.5" fill="#0F172A" />
        <circle cx="91" cy="66" r="4.5" fill="#0F172A" />
        <circle cx="70.6" cy="64.4" r="1.5" fill="#FFFFFF" />
        <circle cx="92.6" cy="64.4" r="1.5" fill="#FFFFFF" />
        <ellipse cx="61" cy="74" rx="4.5" ry="2.6" fill="#FB7185" opacity="0.55" />
        <ellipse cx="99" cy="74" rx="4.5" ry="2.6" fill="#FB7185" opacity="0.55" />
        {species === 'mochac' ? (
          <path d="M76 72 L84 72 L80 78 Z" fill="#F59E0B" />
        ) : (
          <path d="M74 75 Q80 81 86 75" stroke="#0F172A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        )}
      </g>

      {/* Equippable Accessories */}
      {accessory === 'acc-scarf' && (
        <g>
          <path d="M56 89 Q80 99 104 89 L101 97 Q80 107 59 97 Z" fill="#DC2626" />
          <path d="M90 95 L98 114 L88 116 L83 97 Z" fill="#B91C1C" />
        </g>
      )}

      {accessory === 'acc-glasses' && (
        <g stroke="#1E293B" strokeWidth="2.4" fill="#FFFFFF" fillOpacity="0.35">
          <circle cx="69" cy="66" r="8.5" />
          <circle cx="91" cy="66" r="8.5" />
          <line x1="77.5" y1="66" x2="82.5" y2="66" />
        </g>
      )}

      {accessory === 'acc-gradcap' && (
        <g>
          <polygon points="80,26 112,38 80,49 48,38" fill="#1E293B" />
          <rect x="64" y="42" width="32" height="8" rx="3" fill="#0F172A" />
          <line x1="106" y1="39" x2="108" y2="54" stroke="#F59E0B" strokeWidth="2.5" />
          <circle cx="108" cy="56" r="3" fill="#F59E0B" />
        </g>
      )}

      {accessory === 'acc-crown' && (
        <g>
          <path
            d="M60 44 L65 26 L75 37 L80 22 L85 37 L95 26 L100 44 Z"
            fill="#FACC15"
            stroke="#B45309"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="80" cy="36" r="2.6" fill="#DC2626" />
        </g>
      )}
    </svg>
  );
}

export function EggSvg({
  tier,
  ready = false,
  size = 76,
}: {
  tier: EggTier;
  ready?: boolean;
  size?: number;
}) {
  const colors = {
    bronze: { base: '#D97706', spot: '#92400E', shine: '#FDE68A' },
    silver: { base: '#94A3B8', spot: '#475569', shine: '#F1F5F9' },
    gold: { base: '#EAB308', spot: '#A16207', shine: '#FEF9C3' },
  }[tier];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      className={ready ? 'animate-egg-wobble' : ''}
      aria-label={`Trứng linh thú hạng ${tier}`}
    >
      <ellipse cx="48" cy="85" rx="22" ry="5" fill="#0F172A" opacity="0.14" />
      <path
        d="M48 12 C66 12 76 38 76 58 C76 74 64 82 48 82 C32 82 20 74 20 58 C20 38 30 12 48 12 Z"
        fill={colors.base}
      />
      <ellipse cx="38" cy="36" rx="6" ry="12" transform="rotate(-14 38 36)" fill={colors.shine} opacity="0.55" />
      <circle cx="56" cy="52" r="7" fill={colors.spot} opacity="0.4" />
      <circle cx="38" cy="64" r="5" fill={colors.spot} opacity="0.35" />
      {ready && (
        <path
          d="M32 46 L42 52 L48 44 L56 54 L64 46"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
