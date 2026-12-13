import type React from 'react';
import { useCurrentFrame } from 'remotion';
import { C } from './colors';

type Props = {
  x: number;
  y: number;
  /** 0..1 pertumbuhan batang & daun */
  growth: number;
  /** 0..1 panjang akar (digambar di bawah titik y) */
  roots?: number;
  scale?: number;
  phase?: number;
};

const LEAVES = [0.22, 0.42, 0.6, 0.78];

/** Tanaman sayur (SVG <g>). Titik (x, y) = pangkal batang. */
export const Plant: React.FC<Props> = ({ x, y, growth, roots = 0, scale = 1, phase = 0 }) => {
  const frame = useCurrentFrame();
  const sway = Math.sin((frame + phase) / 18) * 3 * growth;
  const H = 170;
  const h = H * growth;
  const topR = 26 * Math.max(0, Math.min(1, (growth - 0.75) / 0.25));

  return (
    <g transform={`translate(${x} ${y}) rotate(${sway}) scale(${scale})`}>
      {/* akar */}
      {[-26, -10, 8, 24].map((dx, i) => {
        const len = 90 + (i % 2) * 30;
        return (
          <path
            key={i}
            d={`M0 0 Q${dx * 0.6} ${len * 0.5} ${dx} ${len}`}
            stroke="#F3E3C3"
            strokeWidth={4}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={len * 1.2}
            strokeDashoffset={len * 1.2 * (1 - roots)}
          />
        );
      })}
      {/* batang */}
      <path
        d={`M0 0 Q6 ${-h * 0.5} 0 ${-h}`}
        stroke={C.stem}
        strokeWidth={8}
        fill="none"
        strokeLinecap="round"
      />
      {/* daun */}
      {LEAVES.map((p, i) => {
        const lg = Math.max(0, Math.min(1, (growth - p + 0.2) / 0.2));
        if (lg <= 0) return null;
        const side = i % 2 === 0 ? 1 : -1;
        const ly = -H * p;
        return (
          <g key={i} transform={`rotate(${side * -32} 0 ${ly})`}>
            <ellipse
              cx={side * 40 * lg}
              cy={ly}
              rx={42 * lg}
              ry={17 * lg}
              fill={i % 2 ? C.leafDark : C.leaf}
            />
            <path
              d={`M0 ${ly} L${side * 70 * lg} ${ly}`}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          </g>
        );
      })}
      {topR > 0 && (
        <>
          <ellipse
            cx={-14}
            cy={-h - 6}
            rx={topR}
            ry={topR * 0.6}
            fill={C.leaf}
            transform={`rotate(-35 ${-14} ${-h - 6})`}
          />
          <ellipse
            cx={14}
            cy={-h - 6}
            rx={topR}
            ry={topR * 0.6}
            fill={C.leafDark}
            transform={`rotate(35 ${14} ${-h - 6})`}
          />
        </>
      )}
    </g>
  );
};
