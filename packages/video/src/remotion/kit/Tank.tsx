import type React from 'react';
import { interpolateColors, useCurrentFrame } from 'remotion';
import { C } from './colors';

type Props = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 = air jernih, 1 = air keruh (amonia) */
  murky?: number;
  children?: React.ReactNode;
};

/** Akuarium / kolam ikan (SVG <g>). children digambar di dalam air (ter-clip). */
export const Tank: React.FC<Props> = ({ id, x, y, w, h, murky = 0, children }) => {
  const frame = useCurrentFrame();
  const top = interpolateColors(murky, [0, 1], [C.waterLight, '#B5C98A']);
  const bottom = interpolateColors(murky, [0, 1], [C.water, '#6E8F4E']);
  const waterTop = 50;

  // permukaan air bergelombang
  const pts: string[] = [];
  for (let i = 0; i <= 24; i++) {
    const px = (w / 24) * i;
    const py = waterTop + Math.sin(i * 0.9 + frame * 0.12) * 6;
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  const wave = `M0,${h} L${pts.join(' L')} L${w},${h} Z`;

  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <rect x={0} y={0} width={w} height={h} rx={36} />
        </clipPath>
      </defs>
      {/* Measured by the scene check (the group also holds fish swimming in from outside). */}
      <rect
        data-benda="kolam"
        x={0}
        y={0}
        width={w}
        height={h}
        rx={36}
        fill="rgba(255,255,255,0.45)"
      />
      <g clipPath={`url(#${id}-clip)`}>
        <path d={wave} fill={`url(#${id}-g)`} />
        {/* kerikil */}
        {Array.from({ length: Math.floor(w / 34) }).map((_, i) => (
          <ellipse
            key={i}
            cx={20 + i * 34}
            cy={h - 18 + (i % 3) * 3}
            rx={20}
            ry={13}
            fill={i % 2 ? '#C9A27A' : '#B48A62'}
          />
        ))}
        {children}
        {/* kilau kaca */}
        <rect
          x={24}
          y={waterTop + 30}
          width={16}
          height={h * 0.45}
          rx={8}
          fill="rgba(255,255,255,0.35)"
        />
      </g>
      <rect
        x={0}
        y={0}
        width={w}
        height={h}
        rx={36}
        fill="none"
        stroke={C.white}
        strokeWidth={10}
      />
    </g>
  );
};
