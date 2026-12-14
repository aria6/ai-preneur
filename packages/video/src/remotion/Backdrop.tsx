import type { SmBackdrop } from '@ai-preneur/shared';
import { AbsoluteFill, interpolate, random, useCurrentFrame } from 'remotion';

import { isLight, usePalette } from './theme';

/**
 * The living background of a video: the campaign gradient (shifting a little on every
 * screen so screens don't look alike), big soft circles in the corners, and a slow moving
 * motif in two depths (far = small, slow, faint; near = bigger, faster). Gradients and
 * simple shapes only — cheap to render on a small server.
 */

/** Gradient angle and light position per screen (cycled), eased between screens. */
const LOOKS = [
  { angle: 160, x: 30, y: 20 },
  { angle: 135, x: 72, y: 28 },
  { angle: 185, x: 50, y: 14 },
  { angle: 120, x: 22, y: 40 },
];

function useScreenLook(starts: number[]) {
  const frame = useCurrentFrame();
  let index = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i]! <= frame) index = i;
  const current = LOOKS[index % LOOKS.length]!;
  const previous = LOOKS[(index + LOOKS.length - 1) % LOOKS.length]!;
  const t =
    index === 0
      ? 1
      : interpolate(frame - starts[index]!, [0, 20], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
  const mix = (a: number, b: number) => a + (b - a) * (1 - (1 - t) ** 2);
  return {
    angle: mix(previous.angle, current.angle) + Math.sin(frame / 90) * 8,
    x: mix(previous.x, current.x) + Math.sin(frame / 70) * 6,
    y: mix(previous.y, current.y) + Math.cos(frame / 85) * 5,
  };
}

export function Backdrop({ kind, starts }: { kind: SmBackdrop; starts: number[] }) {
  const palette = usePalette();
  const frame = useCurrentFrame();
  const look = useScreenLook(starts);
  const light = isLight(palette);
  // Shapes: white on dark themes, a deeper tint of the theme on light ones.
  const ink = light ? palette.accent : '#ffffff';
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${look.x}% ${look.y}%, ${palette.accent}${light ? '24' : '2e'}, transparent 45%), linear-gradient(${look.angle}deg, ${palette.from}, ${palette.to})`,
        }}
      />
      {kind !== 'polos' && (
        <Corners ink={light ? '#ffffff' : palette.accent2} light={light} frame={frame} />
      )}
      {kind === 'gelembung' && <Bubbles ink={ink} light={light} frame={frame} />}
      {kind === 'daun' && <Leaves light={light} frame={frame} />}
      {kind === 'cahaya' && <Specks ink={light ? palette.accent : palette.accent} frame={frame} />}
      {kind === 'titik' && <Dots ink={ink} light={light} frame={frame} />}
      {kind === 'awan' && <Clouds light={light} frame={frame} />}
    </AbsoluteFill>
  );
}

/** Two big soft circles drifting in opposite corners (like the hand-made videos). */
function Corners({ ink, light, frame }: { ink: string; light: boolean; frame: number }) {
  const alpha = light ? '8c' : '1f';
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: -260 + Math.sin(frame / 120) * 30,
          top: 60 + Math.cos(frame / 140) * 30,
          width: 620,
          height: 620,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${ink}${alpha}, ${ink}00 70%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: -300 + Math.cos(frame / 130) * 30,
          bottom: 120 + Math.sin(frame / 150) * 30,
          width: 760,
          height: 760,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${ink}${alpha}, ${ink}00 70%)`,
        }}
      />
    </>
  );
}

const wrap = (value: number, size: number) => ((value % size) + size) % size;

/** Soft bubbles rising, wobbling side to side (blurred rims, no hard outlines). */
function Bubbles({ ink, light, frame }: { ink: string; light: boolean; frame: number }) {
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      <defs>
        <radialGradient id="bd-bubble">
          <stop offset="0.55" stopColor={ink} stopOpacity={0.04} />
          <stop offset="0.82" stopColor={ink} stopOpacity={0.5} />
          <stop offset="1" stopColor={ink} stopOpacity={0} />
        </radialGradient>
      </defs>
      {Array.from({ length: 18 }).map((_, i) => {
        const near = i % 3 === 0;
        const r = (near ? 22 : 10) + random(`b-r-${i}`) * (near ? 20 : 10);
        const speed = (near ? 1.6 : 0.7) + random(`b-s-${i}`) * 0.5;
        const y = 1980 - wrap(frame * speed + random(`b-y-${i}`) * 2100, 2100);
        const x = random(`b-x-${i}`) * 1080 + Math.sin((frame + i * 40) / 40) * (near ? 18 : 8);
        const alpha = (near ? 0.4 : 0.22) * (light ? 1.25 : 1);
        return (
          <g key={i} opacity={alpha}>
            <circle cx={x} cy={y} r={r} fill="url(#bd-bubble)" />
            <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.22} fill={ink} opacity={0.35} />
          </g>
        );
      })}
    </svg>
  );
}

/** Leaves drifting down slowly, turning, faint. */
function Leaves({ light, frame }: { light: boolean; frame: number }) {
  const colors = ['#3DBE5C', '#23893D', '#8BD45E', '#F2B84B'];
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      {Array.from({ length: 12 }).map((_, i) => {
        const near = i % 3 === 0;
        const size = (near ? 44 : 24) + random(`l-r-${i}`) * 16;
        const speed = (near ? 1.2 : 0.6) + random(`l-s-${i}`) * 0.4;
        const y = wrap(frame * speed + random(`l-y-${i}`) * 2100, 2100) - 120;
        const x = random(`l-x-${i}`) * 1080 + Math.sin((frame + i * 50) / 50) * (near ? 60 : 30);
        const turn = Math.sin((frame + i * 30) / 45) * 40 + i * 40;
        const alpha = (near ? 0.24 : 0.13) * (light ? 1.3 : 1);
        return (
          <g
            key={i}
            transform={`translate(${x} ${y}) rotate(${turn}) scale(${size / 40})`}
            opacity={alpha}
          >
            <path
              d="M0 -20 C 16 -16 18 10 0 20 C -18 10 -16 -16 0 -20 Z"
              fill={colors[i % colors.length]}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** Soft light specks floating up and twinkling. */
function Specks({ ink, frame }: { ink: string; frame: number }) {
  return (
    <AbsoluteFill>
      {Array.from({ length: 22 }).map((_, i) => {
        const near = i % 4 === 0;
        const size = (near ? 28 : 12) + random(`c-r-${i}`) * (near ? 20 : 10);
        const speed = (near ? 0.7 : 0.35) + random(`c-s-${i}`) * 0.3;
        const y = 1960 - wrap(frame * speed + random(`c-y-${i}`) * 2000, 2000);
        const x = random(`c-x-${i}`) * 1080 + Math.sin((frame + i * 60) / 60) * 18;
        const twinkle = 0.5 + 0.5 * Math.sin(frame / 18 + i * 1.7);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x - size,
              top: y - size,
              width: size * 2,
              height: size * 2,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${ink}99, ${ink}00 65%)`,
              opacity: (near ? 0.4 : 0.25) * (0.5 + 0.5 * twinkle),
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
}

/** A faint, slowly sliding dot grid with a few soft glowing nodes and links (business). */
function Dots({ ink, light, frame }: { ink: string; light: boolean; frame: number }) {
  const step = 96;
  const shift = (frame * 0.4) % step;
  const nodes = Array.from({ length: 6 }).map((_, i) => ({
    x: 140 + random(`d-x-${i}`) * 800 + Math.sin((frame + i * 70) / 100) * 40,
    y: 200 + random(`d-y-${i}`) * 1500 + Math.cos((frame + i * 50) / 110) * 40,
  }));
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      <defs>
        <radialGradient id="bd-node">
          <stop offset="0" stopColor={ink} stopOpacity={0.7} />
          <stop offset="1" stopColor={ink} stopOpacity={0} />
        </radialGradient>
      </defs>
      <g opacity={light ? 0.16 : 0.1}>
        {Array.from({ length: 13 }).map((_, col) =>
          Array.from({ length: 22 }).map((__, row) => (
            <circle
              key={`${col}-${row}`}
              cx={col * step + shift}
              cy={row * step + shift * 0.5}
              r={2.5}
              fill={ink}
            />
          )),
        )}
      </g>
      <g opacity={light ? 0.22 : 0.14}>
        {nodes.slice(1).map((node, i) => (
          <line
            key={i}
            x1={nodes[i]!.x}
            y1={nodes[i]!.y}
            x2={node.x}
            y2={node.y}
            stroke={ink}
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray="2 14"
            strokeDashoffset={-frame}
          />
        ))}
      </g>
      {nodes.map((node, i) => (
        <circle
          key={`n${i}`}
          cx={node.x}
          cy={node.y}
          r={26 + 4 * Math.sin(frame / 25 + i)}
          fill="url(#bd-node)"
          opacity={light ? 0.5 : 0.35}
        />
      ))}
    </svg>
  );
}

/** Soft clouds (blurred edges) drifting sideways at two depths. */
function Clouds({ light, frame }: { light: boolean; frame: number }) {
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      <defs>
        <radialGradient id="bd-cloud">
          <stop offset="0.35" stopColor="#ffffff" stopOpacity={1} />
          <stop offset="1" stopColor="#ffffff" stopOpacity={0} />
        </radialGradient>
      </defs>
      {Array.from({ length: 6 }).map((_, i) => {
        const near = i % 2 === 0;
        const scale = near ? 1.5 : 0.9;
        const speed = near ? 0.5 : 0.25;
        const x = wrap(frame * speed + random(`a-x-${i}`) * 1600, 1600) - 300;
        const y = 150 + random(`a-y-${i}`) * 1600;
        return (
          <g
            key={i}
            transform={`translate(${x} ${y}) scale(${scale})`}
            opacity={(near ? 0.3 : 0.18) * (light ? 1.5 : 1)}
          >
            <ellipse cx={0} cy={0} rx={150} ry={70} fill="url(#bd-cloud)" />
            <ellipse cx={-80} cy={14} rx={100} ry={56} fill="url(#bd-cloud)" />
            <ellipse cx={80} cy={16} rx={110} ry={54} fill="url(#bd-cloud)" />
          </g>
        );
      })}
    </svg>
  );
}
