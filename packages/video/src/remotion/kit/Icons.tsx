import type React from 'react';
import { C } from './colors';

type P = { size?: number };

export const FishIcon: React.FC<P> = ({ size = 160 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-80 -80 160 160">
    <circle r={78} fill="#DDF5FF" />
    <path d="M-28 0 L-60 -24 Q-52 0 -60 24 Z" fill={C.fishOrangeDark} />
    <ellipse rx={40} ry={24} fill={C.fishOrange} />
    <path d="M-8 -20 Q4 -40 22 -18 Z" fill={C.fishOrangeDark} />
    <circle cx={22} cy={-6} r={7} fill="#fff" />
    <circle cx={24} cy={-6} r={3.5} fill={C.ink} />
  </svg>
);

export const PlantIcon: React.FC<P> = ({ size = 160 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-80 -80 160 160">
    <circle r={78} fill="#E2F8E6" />
    <rect x={-50} y={18} width={100} height={36} rx={10} fill={C.water} />
    <path
      d="M-40 34 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0"
      stroke="#fff"
      strokeWidth={4}
      fill="none"
    />
    <path d="M0 22 L0 -30" stroke={C.stem} strokeWidth={7} strokeLinecap="round" />
    <ellipse cx={-22} cy={-18} rx={24} ry={11} fill={C.leaf} transform="rotate(30 -22 -18)" />
    <ellipse cx={22} cy={-30} rx={24} ry={11} fill={C.leafDark} transform="rotate(-30 22 -30)" />
    <path
      d="M-6 22 q-6 14 -12 22 M6 22 q6 14 12 22 M0 22 v24"
      stroke="#F3E3C3"
      strokeWidth={3}
      fill="none"
    />
  </svg>
);

export const DropIcon: React.FC<P> = ({ size = 130 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-60 -60 120 120">
    <circle r={58} fill="#DDF5FF" />
    <path d="M0 -38 C18 -12 30 2 30 16 A30 30 0 0 1 -30 16 C-30 2 -18 -12 0 -38 Z" fill={C.water} />
    <ellipse cx={-10} cy={12} rx={6} ry={10} fill="rgba(255,255,255,0.6)" />
  </svg>
);

export const LeafIcon: React.FC<P> = ({ size = 130 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-60 -60 120 120">
    <circle r={58} fill="#E2F8E6" />
    <path d="M-30 30 C-34 -20 10 -36 36 -34 C34 -6 20 34 -30 30 Z" fill={C.leaf} />
    <path d="M-30 30 L20 -18" stroke="#fff" strokeWidth={4} strokeLinecap="round" />
  </svg>
);

export const HomeIcon: React.FC<P> = ({ size = 130 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-60 -60 120 120">
    <circle r={58} fill="#FFF2D6" />
    <path
      d="M-34 -2 L0 -32 L34 -2"
      stroke={C.fishOrangeDark}
      strokeWidth={8}
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
    <rect x={-26} y={-4} width={52} height={36} rx={4} fill={C.fishOrange} />
    <rect x={-8} y={10} width={16} height={22} rx={3} fill="#fff" />
  </svg>
);

export const BacteriaIcon: React.FC<P> = ({ size = 160 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-80 -80 160 160">
    <circle r={78} fill="#EFE5FF" />
    <rect x={-46} y={-22} width={92} height={44} rx={22} fill={C.bacteria} />
    <circle cx={-11} cy={0} r={6} fill="#fff" />
    <circle cx={11} cy={0} r={6} fill="#fff" />
    <circle cx={-10} cy={1} r={3} fill={C.ink} />
    <circle cx={12} cy={1} r={3} fill={C.ink} />
    <path d="M-7 11 Q0 16 7 11" stroke={C.ink} strokeWidth={3} fill="none" strokeLinecap="round" />
  </svg>
);

export const WarningIcon: React.FC<P> = ({ size = 70 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="0 0 100 100">
    <path
      d="M50 8 L94 88 L6 88 Z"
      fill={C.yellow}
      stroke={C.ink}
      strokeWidth={6}
      strokeLinejoin="round"
    />
    <rect x={45} y={34} width={10} height={30} rx={5} fill={C.ink} />
    <circle cx={50} cy={75} r={6} fill={C.ink} />
  </svg>
);

export const FilterIcon: React.FC<P> = ({ size = 160 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-80 -80 160 160">
    <circle r={78} fill="#FFF6D6" />
    <rect
      x={-34}
      y={-46}
      width={68}
      height={92}
      rx={14}
      fill={C.waterLight}
      stroke="#fff"
      strokeWidth={5}
    />
    <rect x={-26} y={-36} width={52} height={22} rx={6} fill="#FFD966" />
    <circle cx={-12} cy={6} r={9} fill="none" stroke={C.bacteria} strokeWidth={4} />
    <circle cx={12} cy={6} r={9} fill="none" stroke={C.bacteria} strokeWidth={4} />
    <rect x={-28} y={28} width={56} height={12} rx={4} fill="#6B4A2B" />
  </svg>
);

export const FlokIcon: React.FC<P> = ({ size = 160 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-80 -80 160 160">
    <circle r={78} fill="#F3E9DC" />
    {[
      [0, 0, 22],
      [20, -12, 15],
      [-18, -12, 14],
      [14, 18, 14],
      [-16, 16, 12],
      [0, -26, 11],
    ].map(([x, y, r], i) => (
      <circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? '#8D6E4A' : '#A3825C'} />
    ))}
    <circle cx={-6} cy={-4} r={5} fill={C.bacteria} />
    <circle cx={10} cy={6} r={5} fill={C.bacteria} />
  </svg>
);

export const RecycleIcon: React.FC<P> = ({ size = 160 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-80 -80 160 160">
    <circle r={78} fill="#DDF5FF" />
    <path
      d="M-36 8 A38 38 0 0 1 30 -22"
      stroke={C.waterDeep}
      strokeWidth={12}
      fill="none"
      strokeLinecap="round"
    />
    <path
      d="M36 -8 A38 38 0 0 1 -30 22"
      stroke={C.water}
      strokeWidth={12}
      fill="none"
      strokeLinecap="round"
    />
    <path d="M20 -40 L42 -22 L16 -12 Z" fill={C.waterDeep} />
    <path d="M-20 40 L-42 22 L-16 12 Z" fill={C.water} />
  </svg>
);

export const FeedIcon: React.FC<P> = ({ size = 130 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-60 -60 120 120">
    <circle r={58} fill="#FFF2D6" />
    <path d="M-26 -30 L26 -30 L32 34 L-32 34 Z" fill="#D9B38C" />
    <rect x={-28} y={-38} width={56} height={12} rx={4} fill="#B48A62" />
    {[
      [-12, 0],
      [4, 8],
      [14, -6],
      [-4, 18],
      [-16, 16],
    ].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={5} fill="#8B5A2B" />
    ))}
  </svg>
);

export const HarvestIcon: React.FC<P> = ({ size = 130 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-60 -60 120 120">
    <circle r={58} fill="#E2F8E6" />
    <g transform="translate(-14 10) scale(0.55)">
      <path d="M-28 0 L-60 -24 Q-52 0 -60 24 Z" fill={C.fishOrangeDark} />
      <ellipse rx={40} ry={24} fill={C.fishOrange} />
      <circle cx={22} cy={-6} r={6} fill="#fff" />
    </g>
    <path d="M22 30 L22 -10" stroke={C.stem} strokeWidth={5} strokeLinecap="round" />
    <ellipse cx={12} cy={-14} rx={14} ry={7} fill={C.leaf} transform="rotate(35 12 -14)" />
    <ellipse cx={32} cy={-22} rx={14} ry={7} fill={C.leafDark} transform="rotate(-35 32 -22)" />
  </svg>
);

export const PondIcon: React.FC<P> = ({ size = 130 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-60 -60 120 120">
    <circle r={58} fill="#DDF5FF" />
    <ellipse cx={0} cy={-14} rx={40} ry={12} fill={C.waterLight} stroke="#2C3E50" strokeWidth={4} />
    <path
      d="M-40 -14 L-40 24 A40 12 0 0 0 40 24 L40 -14"
      fill="#2C6E9E"
      stroke="#2C3E50"
      strokeWidth={4}
    />
  </svg>
);

export const AeratorIcon: React.FC<P> = ({ size = 130 }) => (
  <svg data-benda="ikon" width={size} height={size} viewBox="-60 -60 120 120">
    <circle r={58} fill="#EEF2F3" />
    <rect x={-22} y={26} width={44} height={14} rx={6} fill="#95A5A6" />
    {[
      [0, 10, 7],
      [-10, -8, 6],
      [8, -22, 8],
      [-4, -38, 6],
    ].map(([x, y, r], i) => (
      <circle key={i} cx={x} cy={y} r={r} fill="none" stroke={C.waterDeep} strokeWidth={4} />
    ))}
  </svg>
);
