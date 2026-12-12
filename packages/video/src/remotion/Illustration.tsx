import type { ReactElement } from 'react';

/**
 * Flat illustrations (viewBox 0 0 200 200), fixed colors so they read on every palette.
 * Keys and keywords: src/assets/illustration-list.ts. `t` (0..1 loop) drives small idle
 * motions (fins, steam, sparkle) so a picture never looks frozen.
 */
type Draw = (t: number) => ReactElement;

const INK = '#1f2937';
const wave = (t: number, amount: number) => Math.sin(t * Math.PI * 2) * amount;

const DRAWINGS: Record<string, Draw> = {
  'gambar-ikan': (t) => (
    <g>
      <ellipse cx="100" cy="168" rx="70" ry="10" fill="rgba(0,0,0,0.18)" />
      <path d={`M150 100 L185 ${75 + wave(t, 6)} L182 ${125 + wave(t, 6)} Z`} fill="#f97316" />
      <ellipse cx="95" cy="100" rx="65" ry="42" fill="#fb923c" />
      <path d="M60 70 Q95 40 125 68 Z" fill="#f97316" />
      <path d="M70 120 Q95 140 115 124" stroke="#fdba74" strokeWidth="6" fill="none" />
      <circle cx="58" cy="92" r="10" fill="#fff" />
      <circle cx="56" cy="92" r="5" fill={INK} />
      <path
        d="M38 108 Q46 114 54 108"
        stroke={INK}
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M95 75 Q108 100 95 125" stroke="#ea580c" strokeWidth="5" fill="none" />
      <circle cx="28" cy={70 - wave(t, 8)} r="6" fill="#bae6fd" />
      <circle cx="18" cy={48 - wave(t, 8)} r="4" fill="#bae6fd" />
    </g>
  ),
  'gambar-tanaman': (t) => (
    <g>
      <path d="M62 120 H138 L128 180 H72 Z" fill="#c2410c" />
      <rect x="56" y="110" width="88" height="18" rx="6" fill="#ea580c" />
      <path d="M100 112 V60" stroke="#15803d" strokeWidth="7" strokeLinecap="round" />
      <g transform={`rotate(${wave(t, 5)} 100 80)`}>
        <path d="M100 82 Q58 78 50 44 Q90 42 100 82 Z" fill="#22c55e" />
        <path d="M100 70 Q140 64 150 30 Q108 30 100 70 Z" fill="#16a34a" />
        <path d="M100 60 Q92 30 104 14 Q118 34 100 60 Z" fill="#4ade80" />
      </g>
    </g>
  ),
  'gambar-sayur': (t) => (
    <g>
      <ellipse cx="100" cy="172" rx="62" ry="9" fill="rgba(0,0,0,0.18)" />
      <g transform={`rotate(${wave(t, 3)} 100 160)`}>
        <path d="M100 165 Q40 150 42 95 Q70 110 100 165 Z" fill="#15803d" />
        <path d="M100 165 Q160 150 158 95 Q130 110 100 165 Z" fill="#15803d" />
        <path d="M100 165 Q55 120 70 60 Q95 90 100 165 Z" fill="#22c55e" />
        <path d="M100 165 Q145 120 130 60 Q105 90 100 165 Z" fill="#22c55e" />
        <path d="M100 165 Q80 100 100 40 Q120 100 100 165 Z" fill="#4ade80" />
        <path d="M100 160 V70" stroke="#bbf7d0" strokeWidth="4" />
      </g>
    </g>
  ),
  'gambar-air': (t) => (
    <g transform={`translate(0 ${wave(t, 4)})`}>
      <path d="M100 25 Q150 95 150 125 A50 50 0 0 1 50 125 Q50 95 100 25 Z" fill="#38bdf8" />
      <path
        d="M80 120 Q80 145 100 152"
        stroke="#e0f2fe"
        strokeWidth="8"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="122" cy="96" r="7" fill="#e0f2fe" />
    </g>
  ),
  'gambar-matahari': (t) => (
    <g>
      <g transform={`rotate(${t * 45} 100 100)`}>
        {Array.from({ length: 12 }, (_, i) => (
          <rect
            key={i}
            x="95"
            y="12"
            width="10"
            height="26"
            rx="5"
            fill="#fbbf24"
            transform={`rotate(${i * 30} 100 100)`}
          />
        ))}
      </g>
      <circle cx="100" cy="100" r="50" fill="#facc15" />
      <circle cx="100" cy="100" r="38" fill="#fde047" />
    </g>
  ),
  'gambar-rumah': () => (
    <g>
      <rect x="40" y="90" width="120" height="85" fill="#fde68a" />
      <path d="M28 96 L100 34 L172 96 Z" fill="#dc2626" />
      <rect x="128" y="44" width="16" height="34" fill="#991b1b" />
      <rect x="86" y="125" width="30" height="50" rx="4" fill="#92400e" />
      <rect x="52" y="108" width="26" height="24" rx="3" fill="#7dd3fc" />
      <rect x="126" y="108" width="24" height="24" rx="3" fill="#7dd3fc" />
      <rect x="20" y="174" width="160" height="8" rx="4" fill="#16a34a" />
    </g>
  ),
  'gambar-toko': () => (
    <g>
      <rect x="36" y="86" width="128" height="88" fill="#f1f5f9" />
      <path d="M30 60 H170 L178 92 H22 Z" fill="#0ea5e9" />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M${22 + i * 39} 92 Q${41.5 + i * 39} 112 ${61 + i * 39} 92 Z`}
          fill={i % 2 === 0 ? '#0284c7' : '#e0f2fe'}
        />
      ))}
      <rect x="50" y="118" width="46" height="56" fill="#7c2d12" />
      <rect x="108" y="118" width="44" height="34" rx="3" fill="#bae6fd" />
      <rect x="70" y="40" width="60" height="22" rx="6" fill="#facc15" />
    </g>
  ),
  'gambar-uang': (t) => (
    <g>
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <ellipse cx="100" cy={160 - i * 18} rx="52" ry="16" fill="#ca8a04" />
          <rect x="48" y={144 - i * 18} width="104" height="16" fill="#ca8a04" />
          <ellipse cx="100" cy={144 - i * 18} rx="52" ry="16" fill="#facc15" />
        </g>
      ))}
      <g transform={`translate(0 ${wave(t, 5)})`}>
        <circle cx="140" cy="48" r="28" fill="#facc15" stroke="#ca8a04" strokeWidth="6" />
        <rect x="134" y="34" width="12" height="28" rx="4" fill="#ca8a04" />
      </g>
    </g>
  ),
  'gambar-hp': (t) => (
    <g>
      <rect x="58" y="20" width="84" height="160" rx="16" fill={INK} />
      <rect x="66" y="36" width="68" height="124" rx="6" fill="#e0f2fe" />
      <rect x="74" y="46" width="52" height="40" rx="6" fill="#38bdf8" />
      <rect x="74" y="94" width="52" height="8" rx="4" fill="#94a3b8" />
      <rect x="74" y="108" width="36" height="8" rx="4" fill="#94a3b8" />
      <circle cx="118" cy="140" r={10 + wave(t, 2)} fill="#f43f5e" />
      <rect x="88" y="166" width="24" height="5" rx="2.5" fill="#475569" />
    </g>
  ),
  'gambar-orang': (t) => (
    <g>
      <ellipse cx="100" cy="182" rx="50" ry="8" fill="rgba(0,0,0,0.18)" />
      <path d="M52 182 Q52 118 100 118 Q148 118 148 182 Z" fill="#0ea5e9" />
      <circle cx="100" cy="78" r="36" fill="#fcd9b6" />
      <path d="M64 74 Q66 38 100 38 Q136 38 136 74 Q120 56 100 58 Q80 56 64 74 Z" fill={INK} />
      <circle cx="88" cy={82 + wave(t, 0.5)} r="4" fill={INK} />
      <circle cx="112" cy={82 + wave(t, 0.5)} r="4" fill={INK} />
      <path
        d="M88 96 Q100 106 112 96"
        stroke={INK}
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
    </g>
  ),
  'gambar-grafik': (t) => (
    <g>
      <rect x="24" y="24" width="152" height="152" rx="18" fill="#f8fafc" />
      {[40, 70, 100, 130].map((h, i) => (
        <rect
          key={i}
          x={44 + i * 30}
          y={160 - h}
          width="20"
          height={h}
          rx="4"
          fill={i === 3 ? '#22c55e' : '#93c5fd'}
        />
      ))}
      <path
        d="M44 120 L80 96 L110 104 L150 52"
        stroke="#16a34a"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="200"
        strokeDashoffset={200 * (1 - Math.min(1, t * 2))}
      />
      <path
        d="M134 50 L154 48 L150 68"
        stroke="#16a34a"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
      />
    </g>
  ),
  'gambar-kalender': () => (
    <g>
      <rect x="30" y="40" width="140" height="136" rx="16" fill="#f8fafc" />
      <path d="M30 56 Q30 40 46 40 H154 Q170 40 170 56 V78 H30 Z" fill="#ef4444" />
      <rect x="58" y="26" width="12" height="28" rx="6" fill="#475569" />
      <rect x="130" y="26" width="12" height="28" rx="6" fill="#475569" />
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={i}
          x={50 + (i % 3) * 36}
          y={92 + Math.floor(i / 3) * 26}
          width="28"
          height="18"
          rx="4"
          fill={i === 4 ? '#22c55e' : '#cbd5e1'}
        />
      ))}
    </g>
  ),
  'gambar-ide': (t) => (
    <g>
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          x="96"
          y="6"
          width="8"
          height={18 + wave(t, 4)}
          rx="4"
          fill="#fde047"
          transform={`rotate(${-60 + i * 30} 100 92)`}
        />
      ))}
      <circle cx="100" cy="92" r="48" fill="#facc15" />
      <path d="M80 92 Q100 120 120 92" stroke="#ca8a04" strokeWidth="5" fill="none" />
      <rect x="80" y="134" width="40" height="16" rx="4" fill="#94a3b8" />
      <rect x="84" y="152" width="32" height="14" rx="4" fill="#64748b" />
      <rect x="92" y="168" width="16" height="8" rx="4" fill="#475569" />
    </g>
  ),
  'gambar-target': (t) => (
    <g>
      <circle cx="96" cy="104" r="72" fill="#ef4444" />
      <circle cx="96" cy="104" r="54" fill="#f8fafc" />
      <circle cx="96" cy="104" r="36" fill="#ef4444" />
      <circle cx="96" cy="104" r="18" fill="#f8fafc" />
      <g transform={`translate(${wave(t, 2)} ${-wave(t, 2)})`}>
        <path d="M96 104 L170 30" stroke={INK} strokeWidth="7" strokeLinecap="round" />
        <path d="M160 24 L180 20 L176 40 Z" fill="#facc15" />
      </g>
    </g>
  ),
  'gambar-paket': (t) => (
    <g transform={`translate(0 ${wave(t, 3)})`}>
      <path d="M100 30 L168 62 L100 94 L32 62 Z" fill="#fcd34d" />
      <path d="M32 62 L100 94 V176 L32 144 Z" fill="#d97706" />
      <path d="M168 62 L100 94 V176 L168 144 Z" fill="#f59e0b" />
      <path d="M66 46 L134 78 V104" stroke="#fef3c7" strokeWidth="10" fill="none" />
    </g>
  ),
  'gambar-jam': (t) => (
    <g>
      <circle cx="100" cy="104" r="72" fill="#0ea5e9" />
      <circle cx="100" cy="104" r="58" fill="#f8fafc" />
      {Array.from({ length: 12 }, (_, i) => (
        <rect
          key={i}
          x="97"
          y="52"
          width="6"
          height="12"
          rx="3"
          fill="#94a3b8"
          transform={`rotate(${i * 30} 100 104)`}
        />
      ))}
      <rect
        x="96"
        y="70"
        width="8"
        height="38"
        rx="4"
        fill={INK}
        transform={`rotate(${t * 360} 100 104)`}
      />
      <rect
        x="96"
        y="82"
        width="8"
        height="26"
        rx="4"
        fill="#ef4444"
        transform="rotate(120 100 104)"
      />
      <circle cx="100" cy="104" r="8" fill={INK} />
      <rect x="88" y="18" width="24" height="16" rx="4" fill="#0369a1" />
    </g>
  ),
  'gambar-simpan': (t) => (
    <g transform={`translate(0 ${wave(t, 3)})`}>
      <ellipse cx="100" cy="186" rx="46" ry="7" fill="rgba(0,0,0,0.18)" />
      <path
        d="M52 22 H148 Q156 22 156 30 V176 L100 138 L44 176 V30 Q44 22 52 22 Z"
        fill="#ef4444"
      />
      <path d="M52 22 H148 Q156 22 156 30 V44 H44 V30 Q44 22 52 22 Z" fill="#dc2626" />
      <path
        d="M100 62 L109 82 L130 84 L114 98 L119 119 L100 108 L81 119 L86 98 L70 84 L91 82 Z"
        fill="#fde68a"
      />
    </g>
  ),
  'gambar-komentar': (t) => (
    <g>
      <path
        d="M30 40 Q30 24 46 24 H154 Q170 24 170 40 V118 Q170 134 154 134 H84 L50 166 L56 134 H46 Q30 134 30 118 Z"
        fill="#38bdf8"
      />
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          cx={70 + i * 30}
          cy={79 - Math.max(0, Math.sin((t * 3 - i * 0.3) * Math.PI)) * 8}
          r="11"
          fill="#f8fafc"
        />
      ))}
    </g>
  ),
  'gambar-hati': (t) => {
    const beat = 1 + Math.max(0, Math.sin(t * Math.PI * 4)) * 0.06;
    return (
      <g transform={`translate(100 104) scale(${beat}) translate(-100 -104)`}>
        <path
          d="M100 172 C40 130 22 98 22 70 C22 44 42 26 66 26 C82 26 94 34 100 46 C106 34 118 26 134 26 C158 26 178 44 178 70 C178 98 160 130 100 172 Z"
          fill="#f43f5e"
        />
        <path
          d="M58 52 Q44 60 46 78"
          stroke="#fecdd3"
          strokeWidth="9"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    );
  },
  'gambar-bagikan': (t) => (
    <g transform={`translate(${wave(t, 4)} ${-wave(t, 4)})`}>
      <path d="M20 96 L178 26 L136 174 L100 120 Z" fill="#0ea5e9" />
      <path d="M100 120 L178 26 L84 140 Z" fill="#0369a1" />
      <path d="M100 120 L136 174 L178 26 Z" fill="#38bdf8" />
      <path d="M18 150 H52 M30 170 H58" stroke="#bae6fd" strokeWidth="8" strokeLinecap="round" />
    </g>
  ),
  'gambar-centang': (t) => (
    <g>
      <circle cx="100" cy="100" r="76" fill="#22c55e" />
      <circle cx="100" cy="100" r="76" fill="none" stroke="#bbf7d0" strokeWidth="8" opacity="0.6" />
      <path
        d="M62 102 L88 128 L140 74"
        stroke="#f8fafc"
        strokeWidth="18"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="130"
        strokeDashoffset={130 * (1 - Math.min(1, t * 3))}
      />
    </g>
  ),
  'gambar-peringatan': (t) => (
    <g transform={`rotate(${wave(t, 3)} 100 170)`}>
      <path
        d="M100 22 Q108 22 112 30 L180 156 Q186 170 170 172 H30 Q14 170 20 156 L88 30 Q92 22 100 22 Z"
        fill="#facc15"
      />
      <path
        d="M100 32 L172 162 H28 Z"
        fill="none"
        stroke="#eab308"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <rect x="91" y="68" width="18" height="58" rx="9" fill={INK} />
      <circle cx="100" cy="146" r="10" fill={INK} />
    </g>
  ),
  'gambar-kalkulator': () => (
    <g>
      <rect x="46" y="18" width="108" height="166" rx="16" fill="#475569" />
      <rect x="60" y="34" width="80" height="34" rx="6" fill="#bbf7d0" />
      <rect x="104" y="46" width="28" height="10" rx="3" fill="#15803d" />
      {Array.from({ length: 12 }, (_, i) => (
        <rect
          key={i}
          x={60 + (i % 3) * 28}
          y={80 + Math.floor(i / 3) * 24}
          width="22"
          height="18"
          rx="4"
          fill={i === 11 ? '#f97316' : '#e2e8f0'}
        />
      ))}
    </g>
  ),
  'gambar-buku': (t) => (
    <g>
      <ellipse cx="100" cy="178" rx="70" ry="8" fill="rgba(0,0,0,0.18)" />
      <path d="M100 54 Q66 36 28 42 V160 Q66 154 100 172 Z" fill="#f8fafc" />
      <path d="M100 54 Q134 36 172 42 V160 Q134 154 100 172 Z" fill="#e2e8f0" />
      <path d="M28 42 V160 Q66 154 100 172 V180 Q66 162 20 168 V48 Z" fill="#8b5cf6" />
      <path d="M172 42 V160 Q134 154 100 172 V180 Q134 162 180 168 V48 Z" fill="#7c3aed" />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M42 ${70 + i * 20} Q66 ${66 + i * 20} 88 ${74 + i * 20}`}
          stroke="#cbd5e1"
          strokeWidth="5"
          fill="none"
        />
      ))}
      <path
        d={`M114 ${74 + wave(t, 2)} Q136 ${66 + wave(t, 2)} 158 ${70 + wave(t, 2)}`}
        stroke="#a78bfa"
        strokeWidth="5"
        fill="none"
      />
    </g>
  ),
};

export function hasIllustration(key: string): boolean {
  return key in DRAWINGS;
}

export function Illustration({ name, size, t }: { name: string; size: number; t: number }) {
  const draw = DRAWINGS[name];
  if (!draw) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 200 200">
      {draw(t)}
    </svg>
  );
}
