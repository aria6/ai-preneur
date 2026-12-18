import type React from 'react';
import { useCurrentFrame } from 'remotion';

import { C } from './colors';

/**
 * Everyday objects in the kit's style (flat, rounded, soft shading). All are SVG <g> to put
 * inside one full-screen <svg viewBox="0 0 1080 1920">, positioned with x/y; the ones that
 * act have a 0→1 prop the scene drives with `prog(frame, at('…'), …)`.
 */

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (v: number) => Math.min(1, Math.max(0, v));

/** Points of a pipe path: [[x,y], …] (straight segments, rounded corners). */
type Pt = readonly [number, number];

const pathOf = (points: readonly Pt[]) =>
  points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px} ${py}`).join(' ');

const lengthOf = (points: readonly Pt[]) =>
  points.slice(1).reduce((sum, [px, py], i) => {
    const [qx, qy] = points[i] as Pt;
    return sum + Math.hypot(px - qx, py - qy);
  }, 0);

/**
 * Pipe along `titik` ([[x,y],…]) that connects two things. `isi` 0→1 fills it from the
 * first point to the last (water entering); once full, `alir` > 0 shows dashes flowing
 * in its direction. `warna` = content color (water by default; brown for dirty water).
 */
export const Pipa: React.FC<{
  titik: readonly Pt[];
  isi?: number;
  alir?: number;
  warna?: string;
  tebal?: number;
}> = ({ titik, isi = 1, alir = 1, warna = C.water, tebal = 34 }) => {
  const frame = useCurrentFrame();
  const d = pathOf(titik);
  const len = lengthOf(titik);
  const fill = unit(isi);
  return (
    <g data-benda="pipa" strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d={d} stroke="#9AA9B5" strokeWidth={tebal + 10} />
      <path d={d} stroke="#E8EEF2" strokeWidth={tebal} />
      <path
        d={d}
        stroke={warna}
        strokeWidth={tebal - 10}
        strokeDasharray={`${len * fill} ${len + 10}`}
      />
      {fill >= 1 && alir > 0 && (
        <path
          d={d}
          stroke={C.white}
          strokeOpacity={0.7 * unit(alir)}
          strokeWidth={6}
          strokeDasharray="14 34"
          strokeDashoffset={-frame * 4}
        />
      )}
    </g>
  );
};

/**
 * Water container — `jenis` bak (wide tub), tong (drum), ember (bucket), galon. (x, y) =
 * bottom center; `w` = width. `air` 0→1 = water level (animate it to fill or drain);
 * `keruh` 0→1 turns the water murky.
 */
export const Wadah: React.FC<{
  x: number;
  y: number;
  w?: number;
  jenis?: 'bak' | 'tong' | 'ember' | 'galon';
  air?: number;
  keruh?: number;
  warna?: string;
}> = ({ x, y, w = 300, jenis = 'bak', air = 0.7, keruh = 0, warna }) => {
  const frame = useCurrentFrame();
  const ratio = { bak: 0.55, tong: 1.3, ember: 0.9, galon: 1.35 }[jenis];
  const h = w * ratio;
  const top = y - h;
  const level = unit(air);
  const water = keruh > 0 ? mix(C.water, '#8D7B4A', unit(keruh)) : C.water;
  const body =
    warna ?? { bak: '#4FA3C7', tong: '#3E7CB1', ember: '#F2A33A', galon: '#BFE7F7' }[jenis];
  const inset = jenis === 'ember' ? w * 0.12 : 0;
  // Outline: straight sides, or tapered (ember), or narrow neck (galon).
  const shape =
    jenis === 'ember'
      ? `M${x - w / 2} ${top} L${x + w / 2} ${top} L${x + w / 2 - inset} ${y} L${x - w / 2 + inset} ${y} Z`
      : `M${x - w / 2} ${top + 18} Q${x - w / 2} ${top} ${x - w / 2 + 18} ${top} L${x + w / 2 - 18} ${top} Q${x + w / 2} ${top} ${x + w / 2} ${top + 18} L${x + w / 2} ${y - 18} Q${x + w / 2} ${y} ${x + w / 2 - 18} ${y} L${x - w / 2 + 18} ${y} Q${x - w / 2} ${y} ${x - w / 2} ${y - 18} Z`;
  const clipId = `wadah-${Math.round(x)}-${Math.round(y)}`;
  const waterTop = y - (h - 14) * level;
  const wave = Math.sin(frame / 9) * 5;
  return (
    <g data-benda={`wadah ${jenis}`}>
      <defs>
        <clipPath id={clipId}>
          <path d={shape} />
        </clipPath>
      </defs>
      {jenis === 'galon' && (
        <rect
          x={x - w * 0.14}
          y={top - w * 0.18}
          width={w * 0.28}
          height={w * 0.22}
          rx={10}
          fill={body}
        />
      )}
      <path
        d={shape}
        fill={jenis === 'galon' ? 'rgba(191,231,247,0.55)' : 'rgba(255,255,255,0.55)'}
      />
      {level > 0 && (
        <path
          clipPath={`url(#${clipId})`}
          d={`M${x - w / 2} ${waterTop} Q${x - w / 4} ${waterTop - wave} ${x} ${waterTop} T${x + w / 2} ${waterTop} V${y} H${x - w / 2} Z`}
          fill={water}
          opacity={0.9}
        />
      )}
      {jenis !== 'galon' && (
        <path d={shape} fill="none" stroke={body} strokeWidth={14} strokeLinejoin="round" />
      )}
      {jenis === 'tong' &&
        [0.3, 0.7].map((p) => (
          <line
            key={p}
            x1={x - w / 2}
            x2={x + w / 2}
            y1={top + h * p}
            y2={top + h * p}
            stroke={body}
            strokeWidth={10}
          />
        ))}
      {jenis === 'ember' && (
        <path
          d={`M${x - w / 2 + 10} ${top} Q${x} ${top - w * 0.55} ${x + w / 2 - 10} ${top}`}
          fill="none"
          stroke="#8A8F98"
          strokeWidth={8}
        />
      )}
      <rect
        x={x - w / 2 + 22}
        y={top + 26}
        width={14}
        height={h * 0.45}
        rx={7}
        fill="#ffffff"
        opacity={0.5}
      />
    </g>
  );
};

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i] ?? v, t))).join(',')})`;
}

/** Water pump; (x, y) = bottom center. `nyala` 0→1 spins the impeller and shakes it a bit. */
export const Pompa: React.FC<{ x: number; y: number; s?: number; nyala?: number }> = ({
  x,
  y,
  s = 1,
  nyala = 1,
}) => {
  const frame = useCurrentFrame();
  const on = unit(nyala);
  const spin = frame * 14 * on;
  const shake = Math.sin(frame * 2.3) * 1.5 * on;
  return (
    <g data-benda="pompa" transform={`translate(${x + shake} ${y}) scale(${s})`}>
      <rect x={-90} y={-24} width={180} height={24} rx={10} fill="#6B7A88" />
      <rect x={-80} y={-130} width={110} height={100} rx={24} fill="#3E7CB1" />
      <circle cx={70} cy={-80} r={52} fill="#5DA9E9" />
      <circle cx={70} cy={-80} r={36} fill="#E8EEF2" />
      <g transform={`rotate(${spin} 70 -80)`}>
        {[0, 90, 180, 270].map((a) => (
          <path
            key={a}
            transform={`rotate(${a} 70 -80)`}
            d="M70 -80 Q86 -100 70 -112 Q78 -96 70 -80"
            fill="#3E7CB1"
          />
        ))}
      </g>
      <circle cx={70} cy={-80} r={8} fill="#0E2A3B" />
      <circle cx={-56} cy={-104} r={8} fill={on > 0.5 ? '#3DDC84' : '#9AA9B5'} />
    </g>
  );
};

/**
 * Plant shapes: `jenis` sayur (leafy vegetable), buah (bush with fruits), bibit (seedling).
 * (x, y) = base on the ground/hole; `tumbuh` 0→1 grows it (seed → full).
 */
export const Tanaman: React.FC<{
  x: number;
  y: number;
  s?: number;
  jenis?: 'sayur' | 'buah' | 'bibit';
  tumbuh?: number;
  phase?: number;
  warnaBuah?: string;
}> = ({ x, y, s = 1, jenis = 'sayur', tumbuh = 1, phase = 0, warnaBuah = '#F2545B' }) => {
  const frame = useCurrentFrame();
  const g = unit(tumbuh);
  const sway = Math.sin((frame + phase) / 20) * 3 * g;
  const size = jenis === 'bibit' ? 0.45 : 1;
  return (
    <g
      data-benda={`tanaman ${jenis}`}
      transform={`translate(${x} ${y}) scale(${s * size}) rotate(${sway})`}
    >
      {jenis === 'buah' ? (
        <g transform={`scale(${Math.max(0.001, g)})`}>
          <rect x={-8} y={-70} width={16} height={70} rx={6} fill={C.brown} />
          <circle cx={0} cy={-120} r={70} fill={C.leaf} />
          <circle cx={-44} cy={-96} r={44} fill={C.leafDark} opacity={0.6} />
          {[
            [-30, -130],
            [26, -150],
            [36, -96],
            [-6, -88],
          ].map(([fx, fy], i) => (
            <circle key={i} cx={fx} cy={fy} r={14 * unit((g - 0.6) / 0.4)} fill={warnaBuah} />
          ))}
        </g>
      ) : (
        [-55, -25, 0, 25, 55].map((angle, i) => {
          const lg = unit((g - i * 0.08) / 0.6);
          const len = (i === 2 ? 150 : 120) * lg;
          return (
            <g key={angle} transform={`rotate(${angle})`}>
              <path
                d={`M0 0 L0 ${-len * 0.4}`}
                stroke={C.stem}
                strokeWidth={8}
                strokeLinecap="round"
              />
              <ellipse
                cx={0}
                cy={-len * 0.62}
                rx={Math.max(0.1, 34 * lg)}
                ry={Math.max(0.1, len * 0.42)}
                fill={i % 2 ? C.leafDark : C.leaf}
              />
              <line
                x1={0}
                y1={-len * 0.3}
                x2={0}
                y2={-len * 0.95}
                stroke="#ffffff"
                strokeOpacity={0.35}
                strokeWidth={4}
              />
            </g>
          );
        })
      )}
    </g>
  );
};

/**
 * Tiered plant rack (vertical farming / hidroponik). (x, y) = bottom center; `tingkat`
 * shelves, each with `isi` plants; `tumbuh` 0→1 grows the plants shelf by shelf from the
 * bottom; `air` 0→1 fills the gutters.
 */
export const RakTanaman: React.FC<{
  x: number;
  y: number;
  w?: number;
  tingkat?: number;
  isi?: number;
  tumbuh?: number;
  air?: number;
  jenis?: 'sayur' | 'buah' | 'bibit';
}> = ({ x, y, w = 560, tingkat = 3, isi = 4, tumbuh = 1, air = 1, jenis = 'sayur' }) => {
  const gap = 210;
  const h = gap * tingkat + 40;
  const left = x - w / 2;
  return (
    <g data-benda="rak tanaman">
      <rect x={left} y={y - h} width={18} height={h} rx={8} fill="#B0BCC6" />
      <rect x={left + w - 18} y={y - h} width={18} height={h} rx={8} fill="#B0BCC6" />
      {Array.from({ length: tingkat }, (_, level) => {
        const gy = y - 30 - level * gap;
        const grow = unit(tumbuh * tingkat - level);
        return (
          <g key={level}>
            {Array.from({ length: isi }, (_, i) => (
              <Tanaman
                key={i}
                x={left + 50 + ((w - 100) / Math.max(1, isi - 1)) * i}
                y={gy - 22}
                s={0.62}
                jenis={jenis}
                tumbuh={grow}
                phase={i * 13 + level * 7}
              />
            ))}
            <rect x={left + 10} y={gy - 26} width={w - 20} height={40} rx={18} fill="#E8EEF2" />
            <rect
              x={left + 22}
              y={gy - 16}
              width={Math.max(0, (w - 44) * unit(air))}
              height={20}
              rx={10}
              fill={C.water}
            />
          </g>
        );
      })}
    </g>
  );
};

/**
 * Simple person (flat, friendly). (x, y) = feet; `pose`: berdiri, menunjuk (points to the
 * right, or left with `balik`), berpikir (hand on chin + thought dots), senang (arms up).
 */
export const Orang: React.FC<{
  x: number;
  y: number;
  s?: number;
  pose?: 'berdiri' | 'menunjuk' | 'berpikir' | 'senang';
  balik?: boolean;
  baju?: string;
  kulit?: string;
  rambut?: string;
  phase?: number;
}> = ({
  x,
  y,
  s = 1,
  pose = 'berdiri',
  balik = false,
  baju = '#3E7CB1',
  kulit = '#F1C27D',
  rambut = '#3B2A20',
  phase = 0,
}) => {
  const frame = useCurrentFrame();
  const breathe = Math.sin((frame + phase) / 14) * 2;
  const wave = Math.sin((frame + phase) / 6) * 8;
  const arm = (ax: number, ay: number, angle: number) => (
    <g transform={`rotate(${angle} ${ax} ${ay})`}>
      <rect x={ax - 11} y={ay} width={22} height={92} rx={11} fill={baju} />
      <circle cx={ax} cy={ay + 96} r={14} fill={kulit} />
    </g>
  );
  const arms: Record<string, [number, number]> = {
    berdiri: [12, -12],
    menunjuk: [10, -92 + wave * 0.3],
    berpikir: [12, 0],
    senang: [150 + wave, -150 - wave],
  };
  const [leftArm, rightArm] = arms[pose] ?? [12, -12];
  return (
    <g data-benda="orang" transform={`translate(${x} ${y}) scale(${balik ? -s : s} ${s})`}>
      <rect x={-34} y={-150} width={26} height={150} rx={13} fill="#2F3E4E" />
      <rect x={8} y={-150} width={26} height={150} rx={13} fill="#2F3E4E" />
      <g transform={`translate(0 ${breathe})`}>
        {arm(-52, -330, leftArm)}
        <rect x={-62} y={-345} width={124} height={210} rx={46} fill={baju} />
        {pose !== 'berpikir' && arm(52, -330, rightArm)}
        <rect x={-14} y={-372} width={28} height={30} fill={kulit} />
        <circle cx={0} cy={-425} r={62} fill={kulit} />
        <path
          d="M-64 -430 Q-60 -500 0 -497 Q60 -500 64 -430 Q40 -470 0 -466 Q-40 -470 -64 -430 Z"
          fill={rambut}
        />
        <circle cx={-22} cy={-422} r={7} fill={C.ink} />
        <circle cx={22} cy={-422} r={7} fill={C.ink} />
        <path
          d={pose === 'berpikir' ? 'M-14 -390 L14 -394' : 'M-20 -396 Q0 -378 20 -396'}
          stroke={C.ink}
          strokeWidth={6}
          fill="none"
          strokeLinecap="round"
        />
        {pose === 'berpikir' && (
          // Bent arm, hand on the chin (drawn over the body).
          <g>
            <path
              d="M52 -326 L86 -246 L22 -362"
              stroke={baju}
              strokeWidth={22}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <circle cx={20} cy={-366} r={14} fill={kulit} />
          </g>
        )}
        {pose === 'berpikir' &&
          [0, 1, 2].map((i) => (
            <circle
              key={i}
              cx={70 + i * 34}
              cy={-500 - i * 36}
              r={10 + i * 6}
              fill={C.white}
              opacity={0.5 + 0.5 * Math.max(0, Math.sin((frame - i * 6) / 8))}
            />
          ))}
      </g>
    </g>
  );
};

/** Gold coin with "Rp"; `putar` 0→1 flips it once. */
export const Koin: React.FC<{
  x: number;
  y: number;
  r?: number;
  putar?: number;
  label?: string;
}> = ({ x, y, r = 60, putar = 0, label = 'Rp' }) => {
  const sx = Math.max(0.05, Math.abs(Math.cos(unit(putar) * Math.PI * 2)));
  return (
    <g data-benda="koin" transform={`translate(${x} ${y}) scale(${sx} 1)`}>
      <circle r={r} fill="#E0A800" />
      <circle r={r * 0.86} fill={C.yellow} />
      <circle r={r * 0.7} fill="none" stroke="#E0A800" strokeWidth={r * 0.06} />
      <text
        y={r * 0.2}
        textAnchor="middle"
        fontSize={r * 0.6}
        fontWeight={900}
        fill="#B07D00"
        fontFamily="sans-serif"
      >
        {label}
      </text>
    </g>
  );
};

/** Banknote (Rupiah-green); `jumlah` notes in a small fanned stack. */
export const Uang: React.FC<{ x: number; y: number; s?: number; jumlah?: number }> = ({
  x,
  y,
  s = 1,
  jumlah = 3,
}) => (
  <g data-benda="uang" transform={`translate(${x} ${y}) scale(${s})`}>
    {Array.from({ length: jumlah }, (_, i) => (
      <g key={i} transform={`rotate(${(i - (jumlah - 1) / 2) * 10})`}>
        <rect x={-110} y={-55} width={220} height={110} rx={14} fill="#3BAA6B" />
        <rect
          x={-96}
          y={-42}
          width={192}
          height={84}
          rx={10}
          fill="none"
          stroke="#C9F2D9"
          strokeWidth={4}
        />
        <circle r={26} fill="#C9F2D9" />
        <text
          y={9}
          textAnchor="middle"
          fontSize={26}
          fontWeight={900}
          fill="#2B7A4C"
          fontFamily="sans-serif"
        >
          Rp
        </text>
      </g>
    ))}
  </g>
);

/** House; (x, y) = bottom center, `w` = width. `lampu` 0→1 lights the windows. */
export const Rumah: React.FC<{
  x: number;
  y: number;
  w?: number;
  lampu?: number;
  warna?: string;
}> = ({ x, y, w = 360, lampu = 0, warna = '#FFF3E0' }) => {
  const h = w * 0.62;
  const win = mix('#9FD3F0', '#FFD23F', unit(lampu));
  return (
    <g data-benda="rumah">
      <rect x={x - w / 2} y={y - h} width={w} height={h} rx={10} fill={warna} />
      <path
        d={`M${x - w / 2 - 30} ${y - h + 6} L${x} ${y - h - w * 0.42} L${x + w / 2 + 30} ${y - h + 6} Z`}
        fill="#E86A4A"
        strokeLinejoin="round"
      />
      <rect
        x={x - w * 0.1}
        y={y - h * 0.55}
        width={w * 0.2}
        height={h * 0.55}
        rx={8}
        fill="#A8693F"
      />
      <rect x={x - w * 0.38} y={y - h * 0.7} width={w * 0.18} height={w * 0.16} rx={8} fill={win} />
      <rect x={x + w * 0.2} y={y - h * 0.7} width={w * 0.18} height={w * 0.16} rx={8} fill={win} />
    </g>
  );
};

/**
 * Phone (x, y = center, h = height) showing `children` on its screen (SVG content in the
 * screen's own box: 0..w-24 × 0..h-60). `notif` 0→1 pops a red badge.
 */
export const Ponsel: React.FC<{
  x: number;
  y: number;
  h?: number;
  notif?: number;
  layar?: string;
  children?: React.ReactNode;
}> = ({ x, y, h = 520, notif = 0, layar = '#E6FBFF', children }) => {
  const w = h * 0.5;
  const n = unit(notif);
  return (
    <g data-benda="ponsel" transform={`translate(${x - w / 2} ${y - h / 2})`}>
      <rect width={w} height={h} rx={w * 0.14} fill="#22303D" />
      <rect x={12} y={30} width={w - 24} height={h - 60} rx={w * 0.08} fill={layar} />
      <svg x={12} y={30} width={w - 24} height={h - 60} overflow="hidden">
        {children}
      </svg>
      <rect x={w / 2 - 30} y={12} width={60} height={8} rx={4} fill="#4A5B6B" />
      {n > 0 && (
        <g transform={`translate(${w - 6} 6) scale(${Math.max(0.001, n)})`}>
          <circle r={30} fill="#F2545B" />
          <text
            y={11}
            textAnchor="middle"
            fontSize={32}
            fontWeight={900}
            fill="#fff"
            fontFamily="sans-serif"
          >
            1
          </text>
        </g>
      )}
    </g>
  );
};

/** Sun with slowly turning rays; `terbit` 0→1 raises it by 160 px and fades it in. */
export const Matahari: React.FC<{ x: number; y: number; r?: number; terbit?: number }> = ({
  x,
  y,
  r = 90,
  terbit = 1,
}) => {
  const frame = useCurrentFrame();
  const t = unit(terbit);
  return (
    <g data-benda="matahari" transform={`translate(${x} ${y + (1 - t) * 160})`} opacity={t}>
      <g transform={`rotate(${frame * 0.6})`}>
        {Array.from({ length: 12 }, (_, i) => (
          <rect
            key={i}
            x={-8}
            y={-r * 1.6}
            width={16}
            height={r * 0.36}
            rx={8}
            fill="#FFC53D"
            transform={`rotate(${i * 30})`}
          />
        ))}
      </g>
      <circle r={r * 1.15} fill="#FFE27A" opacity={0.45} />
      <circle r={r} fill="#FFC53D" />
    </g>
  );
};

/**
 * Bar/line chart that draws itself: `nilai` (any numbers), `arah` naik/turun only picks the
 * color (green/red) and the arrow. (x, y) = bottom-left, size w × h. `tampil` 0→1 draws it.
 */
export const Grafik: React.FC<{
  x: number;
  y: number;
  w?: number;
  h?: number;
  nilai: readonly number[];
  arah?: 'naik' | 'turun';
  jenis?: 'batang' | 'garis';
  tampil?: number;
}> = ({ x, y, w = 600, h = 400, nilai, arah = 'naik', jenis = 'batang', tampil = 1 }) => {
  const t = unit(tampil);
  const max = Math.max(1, ...nilai);
  const color = arah === 'naik' ? '#22B07D' : '#F2545B';
  const step = w / Math.max(1, nilai.length);
  const pts = nilai.map((v, i) => [x + step * (i + 0.5), y - (v / max) * (h - 40)] as const);
  const last = pts[pts.length - 1];
  const lineLen = lengthOf(pts);
  return (
    <g data-benda="grafik">
      <rect
        x={x - 20}
        y={y - h - 20}
        width={w + 40}
        height={h + 40}
        rx={28}
        fill="#ffffff"
        opacity={0.9}
      />
      <line
        x1={x}
        y1={y}
        x2={x + w}
        y2={y}
        stroke="#B0BCC6"
        strokeWidth={6}
        strokeLinecap="round"
      />
      {jenis === 'batang' ? (
        nilai.map((v, i) => {
          const bt = unit(t * nilai.length - i);
          const bh = (v / max) * (h - 40) * bt;
          return (
            <rect
              key={i}
              x={x + step * i + step * 0.18}
              y={y - bh}
              width={step * 0.64}
              height={bh}
              rx={12}
              fill={color}
              opacity={0.55 + 0.45 * (i / Math.max(1, nilai.length - 1))}
            />
          );
        })
      ) : (
        <>
          <path
            d={pathOf(pts)}
            fill="none"
            stroke={color}
            strokeWidth={12}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${lineLen * t} ${lineLen + 10}`}
          />
          {pts.map(([px, py], i) =>
            unit(t * nilai.length - i) > 0.5 ? (
              <circle key={i} cx={px} cy={py} r={12} fill={color} />
            ) : null,
          )}
        </>
      )}
      {t >= 1 && last && (
        <g transform={`translate(${last[0]} ${last[1] - 70})`}>
          <path
            d={
              arah === 'naik'
                ? 'M0 -40 L30 0 L12 0 L12 34 L-12 34 L-12 0 L-30 0 Z'
                : 'M0 40 L30 0 L12 0 L12 -34 L-12 -34 L-12 0 L-30 0 Z'
            }
            fill={color}
          />
        </g>
      )}
    </g>
  );
};
