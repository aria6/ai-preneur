import type React from 'react';
import { interpolateColors, useCurrentFrame } from 'remotion';
import { C } from './colors';

const FLOK_BLOBS: [number, number, number][] = [
  [0, 0, 16],
  [14, -8, 11],
  [-13, -9, 10],
  [10, 12, 10],
  [-12, 11, 9],
  [0, -18, 8],
  [20, 6, 7],
  [-20, 2, 7],
];

/** Gumpalan flok (mikroba + limbah) */
export const Flok: React.FC<{ x: number; y: number; s?: number; phase?: number }> = ({
  x,
  y,
  s = 1,
  phase = 0,
}) => {
  const frame = useCurrentFrame();
  const rot = frame * 0.6 + phase * 10;
  const dy = Math.sin((frame + phase * 7) / 20) * 8;
  if (s <= 0.01) return null;
  return (
    <g transform={`translate(${x} ${y + dy}) rotate(${rot}) scale(${s})`}>
      {FLOK_BLOBS.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill={i % 2 ? '#8D6E4A' : '#A3825C'} opacity={0.92} />
      ))}
      {[
        [-6, -4],
        [8, 4],
        [-10, 10],
        [12, -10],
      ].map(([cx, cy], i) => (
        <circle key={`m${i}`} cx={cx} cy={cy} r={3.5} fill={C.bacteria} />
      ))}
    </g>
  );
};

/**
 * Batu aerator + gelembung oksigen naik setinggi h. Selang udaranya naik sampai `selang`
 * (y ujung atas; bawaan sedikit di atas gelembung — inside a Tank that is its rim), lalu
 * membelok ke samping; tidak pernah menembus layar.
 */
export const Aerator: React.FC<{
  x: number;
  y: number;
  h: number;
  on: number;
  spread?: number;
  selang?: number;
}> = ({ x, y, h, on, spread = 40, selang }) => {
  const frame = useCurrentFrame();
  const top = Math.min(y - 20, selang ?? y - h - 70);
  return (
    <g>
      <path
        d={`M${x} ${y} L${x} ${top + 24} Q${x} ${top} ${x + 24} ${top} L${x + 60} ${top}`}
        fill="none"
        stroke="#7F8C8D"
        strokeWidth={6}
        strokeLinecap="round"
      />
      <rect x={x - 34} y={y - 14} width={68} height={28} rx={12} fill="#95A5A6" />
      {on > 0 &&
        Array.from({ length: 14 }).map((_, i) => {
          const t = ((frame * 5 + (i * h) / 14) % h) / h;
          const bx = x + Math.sin(i * 2.3 + frame / 9) * spread * t + ((i % 3) - 1) * 10;
          const by = y - 20 - t * h;
          const r = 6 + (i % 4) * 2 + t * 6;
          return (
            <circle
              key={i}
              cx={bx}
              cy={by}
              r={r}
              fill="rgba(255,255,255,0.35)"
              stroke="rgba(255,255,255,0.95)"
              strokeWidth={2.5}
              opacity={on * (1 - t * 0.6)}
            />
          );
        })}
    </g>
  );
};

/** Tabung filter: busa (penyaring kasar) + bioball, endapan kotoran di dasar */
export const Filter: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  sediment: number;
  dirty: number;
}> = ({ x, y, w, h, sediment, dirty }) => {
  const frame = useCurrentFrame();
  const water = interpolateColors(dirty, [0, 1], [C.waterLight, '#A9B87A']);
  const sedH = 70 * sediment;
  return (
    <g data-benda="filter" transform={`translate(${x} ${y})`}>
      <rect x={0} y={0} width={w} height={h} rx={28} fill={water} opacity={0.85} />
      {/* busa */}
      <rect x={18} y={60} width={w - 36} height={h * 0.22} rx={14} fill="#FFD966" />
      {Array.from({ length: 12 }).map((_, i) => (
        <circle
          key={i}
          cx={36 + (i % 6) * ((w - 72) / 5)}
          cy={60 + 22 + Math.floor(i / 6) * 34}
          r={7}
          fill="#E8B730"
        />
      ))}
      {/* bioball */}
      {Array.from({ length: 10 }).map((_, i) => (
        <circle
          key={`b${i}`}
          cx={40 + (i % 5) * ((w - 80) / 4)}
          cy={60 + h * 0.22 + 50 + Math.floor(i / 5) * 56 + Math.sin((frame + i * 9) / 15) * 3}
          r={24}
          fill="none"
          stroke={C.bacteria}
          strokeWidth={6}
        />
      ))}
      {/* endapan */}
      <rect x={10} y={h - 10 - sedH} width={w - 20} height={sedH} rx={12} fill="#6B4A2B" />
      <rect
        x={0}
        y={0}
        width={w}
        height={h}
        rx={28}
        fill="none"
        stroke={C.white}
        strokeWidth={10}
      />
    </g>
  );
};
