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

/** Bubbles rising, wobbling side to side. */
function Bubbles({ ink, light, frame }: { ink: string; light: boolean; frame: number }) {
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      {Array.from({ length: 22 }).map((_, i) => {
        const near = i % 3 === 0;
        const r = (near ? 16 : 7) + random(`b-r-${i}`) * (near ? 18 : 9);
        const speed = (near ? 2.4 : 1.1) + random(`b-s-${i}`) * 0.8;
        const y = 1980 - wrap(frame * speed + random(`b-y-${i}`) * 2100, 2100);
        const x = random(`b-x-${i}`) * 1080 + Math.sin((frame + i * 40) / 30) * (near ? 22 : 10);
        const alpha = (near ? 0.35 : 0.18) * (light ? 1.4 : 1);
        return (
          <g key={i} opacity={alpha}>
            <circle cx={x} cy={y} r={r} fill="none" stroke={ink} strokeWidth={near ? 4 : 3} />
            <circle cx={x - r * 0.35} cy={y - r * 0.35} r={r * 0.25} fill={ink} />
          </g>
        );
      })}
    </svg>
  );
}

/** Leaves drifting down, turning slowly. */
function Leaves({ light, frame }: { light: boolean; frame: number }) {
  const colors = ['#3DBE5C', '#23893D', '#8BD45E', '#F2B84B'];
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      {Array.from({ length: 14 }).map((_, i) => {
        const near = i % 3 === 0;
        const size = (near ? 46 : 24) + random(`l-r-${i}`) * 18;
        const speed = (near ? 1.8 : 0.9) + random(`l-s-${i}`) * 0.6;
        const y = wrap(frame * speed + random(`l-y-${i}`) * 2100, 2100) - 120;
        const x = random(`l-x-${i}`) * 1080 + Math.sin((frame + i * 50) / 40) * (near ? 70 : 35);
        const turn = Math.sin((frame + i * 30) / 35) * 50 + i * 40;
        const alpha = (near ? 0.5 : 0.28) * (light ? 1.3 : 1);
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
            <path d="M0 -18 L0 18" stroke="rgba(0,0,0,0.18)" strokeWidth={1.5} />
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
      {Array.from({ length: 26 }).map((_, i) => {
        const near = i % 4 === 0;
        const size = (near ? 26 : 10) + random(`c-r-${i}`) * (near ? 20 : 10);
        const speed = (near ? 0.9 : 0.45) + random(`c-s-${i}`) * 0.4;
        const y = 1960 - wrap(frame * speed + random(`c-y-${i}`) * 2000, 2000);
        const x = random(`c-x-${i}`) * 1080 + Math.sin((frame + i * 60) / 50) * 20;
        const twinkle = 0.5 + 0.5 * Math.sin(frame / 12 + i * 1.7);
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
              background: `radial-gradient(circle, ${ink}cc, ${ink}00 65%)`,
              opacity: (near ? 0.55 : 0.35) * (0.4 + 0.6 * twinkle),
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
}

/** A slowly sliding dot grid with a few lines linking nodes (business / tech). */
function Dots({ ink, light, frame }: { ink: string; light: boolean; frame: number }) {
  const step = 90;
  const shift = (frame * 0.6) % step;
  const nodes = Array.from({ length: 7 }).map((_, i) => ({
    x: 140 + random(`d-x-${i}`) * 800 + Math.sin((frame + i * 70) / 80) * 40,
    y: 200 + random(`d-y-${i}`) * 1500 + Math.cos((frame + i * 50) / 90) * 40,
  }));
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }} opacity={light ? 0.35 : 0.22}>
      {Array.from({ length: 13 }).map((_, col) =>
        Array.from({ length: 23 }).map((__, row) => (
          <circle
            key={`${col}-${row}`}
            cx={col * step + shift}
            cy={row * step + shift * 0.5}
            r={3}
            fill={ink}
          />
        )),
      )}
      {nodes.slice(1).map((node, i) => (
        <line
          key={i}
          x1={nodes[i]!.x}
          y1={nodes[i]!.y}
          x2={node.x}
          y2={node.y}
          stroke={ink}
          strokeWidth={3}
          strokeDasharray="10 14"
          strokeDashoffset={-frame * 1.5}
        />
      ))}
      {nodes.map((node, i) => (
        <circle
          key={`n${i}`}
          cx={node.x}
          cy={node.y}
          r={10 + 3 * Math.sin(frame / 15 + i)}
          fill={ink}
        />
      ))}
    </svg>
  );
}

/** Soft clouds drifting sideways at two depths. */
function Clouds({ light, frame }: { light: boolean; frame: number }) {
  const fill = light ? '#ffffff' : 'rgba(255,255,255,0.9)';
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute' }}>
      {Array.from({ length: 7 }).map((_, i) => {
        const near = i % 2 === 0;
        const scale = near ? 1.4 : 0.8;
        const speed = near ? 0.8 : 0.4;
        const x = wrap(frame * speed + random(`a-x-${i}`) * 1600, 1600) - 300;
        const y = 150 + random(`a-y-${i}`) * 1600;
        return (
          <g
            key={i}
            transform={`translate(${x} ${y}) scale(${scale})`}
            opacity={(near ? 0.4 : 0.22) * (light ? 1.6 : 1)}
          >
            <ellipse cx={0} cy={0} rx={110} ry={46} fill={fill} />
            <ellipse cx={-60} cy={10} rx={70} ry={36} fill={fill} />
            <ellipse cx={55} cy={14} rx={80} ry={34} fill={fill} />
            <ellipse cx={10} cy={-28} rx={62} ry={40} fill={fill} />
          </g>
        );
      })}
    </svg>
  );
}
