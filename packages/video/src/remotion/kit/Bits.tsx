import type React from 'react';
import { interpolateColors, useCurrentFrame } from 'remotion';
import { C } from './colors';

/** Bakteri lucu (SVG <g>) */
export const Bacterium: React.FC<{
  x: number;
  y: number;
  size?: number;
  phase?: number;
  scale?: number;
}> = ({ x, y, size = 1, phase = 0, scale = 1 }) => {
  const frame = useCurrentFrame();
  const rot = Math.sin((frame + phase) / 10) * 18;
  const dx = Math.sin((frame + phase) / 23) * 14;
  const dy = Math.cos((frame + phase) / 19) * 12;
  const s = size * scale;
  if (s < 0.005) return null; // jangan render scale(0): bisa bikin Chrome Linux crash
  return (
    <g transform={`translate(${x + dx} ${y + dy}) rotate(${rot}) scale(${s})`}>
      {[-30, -15, 0, 15, 30].map((cx, i) => (
        <path
          key={i}
          d={`M${cx} -22 q${Math.sin((frame + i * 5) / 4) * 5} -10 0 -18`}
          stroke={C.bacteria}
          strokeWidth={3}
          fill="none"
          strokeLinecap="round"
        />
      ))}
      <rect x={-52} y={-24} width={104} height={48} rx={24} fill={C.bacteria} />
      <rect x={-40} y={-16} width={40} height={10} rx={5} fill="rgba(255,255,255,0.3)" />
      <circle cx={-12} cy={2} r={6} fill={C.white} />
      <circle cx={12} cy={2} r={6} fill={C.white} />
      <circle cx={-11} cy={3} r={3} fill={C.ink} />
      <circle cx={13} cy={3} r={3} fill={C.ink} />
      <path
        d="M-8 13 Q0 19 8 13"
        stroke={C.ink}
        strokeWidth={3}
        fill="none"
        strokeLinecap="round"
      />
    </g>
  );
};

/** Molecule bubble that changes from bad (red, t=0) to good (green, t=1), e.g. ammonia → nitrate. */
export const Molecule: React.FC<{
  x: number;
  y: number;
  t: number;
  r?: number;
  opacity?: number;
  /** Text before / after the change (plain letters and digits only). */
  labels?: [string, string];
}> = ({ x, y, t, r = 46, opacity = 1, labels = ['NH3', 'NO3'] }) => {
  const fill = interpolateColors(t, [0, 1], [C.ammonia, C.nitrate]);
  const label = t < 0.5 ? labels[0] : labels[1];
  const squash = 1 - Math.sin(Math.min(t, 1) * Math.PI) * 0.35;
  return (
    <g transform={`translate(${x} ${y}) scale(${squash})`} opacity={opacity}>
      <circle r={r} fill={fill} />
      <circle cx={-r * 0.35} cy={-r * 0.35} r={r * 0.22} fill="rgba(255,255,255,0.45)" />
      <text textAnchor="middle" dy={r * 0.25} fontSize={r * 0.62} fontWeight={800} fill={C.white}>
        {label}
      </text>
    </g>
  );
};

/** Gelembung udara kecil */
export const Bubble: React.FC<{ x: number; y: number; r: number; opacity?: number }> = ({
  x,
  y,
  r,
  opacity = 1,
}) => (
  <g opacity={opacity}>
    <circle
      cx={x}
      cy={y}
      r={r}
      fill="rgba(255,255,255,0.25)"
      stroke="rgba(255,255,255,0.85)"
      strokeWidth={3}
    />
    <circle cx={x - r * 0.35} cy={y - r * 0.35} r={r * 0.25} fill="rgba(255,255,255,0.9)" />
  </g>
);

/** Panah melengkung dengan animasi gambar (progress 0..1) */
export const FlowArrow: React.FC<{
  d: string;
  length: number;
  progress: number;
  color?: string;
  width?: number;
  dashed?: boolean;
}> = ({ d, length, progress, color = C.waterDeep, width = 14, dashed = false }) => {
  const frame = useCurrentFrame();
  return (
    <g>
      <path
        d={d}
        stroke={color}
        strokeWidth={width}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${length} ${length}`}
        strokeDashoffset={length * (1 - progress)}
      />
      {dashed && progress > 0.9 && (
        <path
          d={d}
          stroke="rgba(255,255,255,0.9)"
          strokeWidth={width * 0.45}
          fill="none"
          strokeLinecap="round"
          strokeDasharray="2 30"
          strokeDashoffset={-frame * 3}
          opacity={(progress - 0.9) * 10}
        />
      )}
    </g>
  );
};
