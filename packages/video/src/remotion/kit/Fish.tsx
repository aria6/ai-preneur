import type React from 'react';
import { useCurrentFrame } from 'remotion';
import { C } from './colors';

type Props = {
  x: number;
  y: number;
  size?: number;
  color?: string;
  dark?: string;
  flip?: boolean;
  phase?: number;
};

/** Ikan kartun (SVG <g>), menghadap kanan; flip=true menghadap kiri */
export const Fish: React.FC<Props> = ({
  x,
  y,
  size = 1,
  color = C.fishOrange,
  dark = C.fishOrangeDark,
  flip = false,
  phase = 0,
}) => {
  const frame = useCurrentFrame();
  const tail = Math.sin((frame + phase) * 0.35) * 14;
  const bob = Math.sin((frame + phase) * 0.08) * 4;
  return (
    <g transform={`translate(${x} ${y + bob}) scale(${flip ? -size : size} ${size})`}>
      <g transform={`rotate(${tail} -30 0)`}>
        <path d="M-28 0 L-62 -24 Q-54 0 -62 24 Z" fill={dark} />
      </g>
      <path d="M-8 -20 Q4 -40 22 -18 Z" fill={dark} />
      <path d="M-2 18 Q6 32 16 18 Z" fill={dark} />
      <ellipse cx={0} cy={0} rx={40} ry={24} fill={color} />
      <ellipse cx={6} cy={8} rx={22} ry={9} fill="rgba(255,255,255,0.25)" />
      <path
        d="M-4 -12 Q4 0 -4 12"
        stroke={dark}
        strokeWidth={3}
        fill="none"
        strokeLinecap="round"
      />
      <circle cx={22} cy={-6} r={7} fill={C.white} />
      <circle cx={24} cy={-6} r={3.5} fill={C.ink} />
      <path
        d="M34 6 Q38 9 34 11"
        stroke={dark}
        strokeWidth={2.5}
        fill="none"
        strokeLinecap="round"
      />
    </g>
  );
};
