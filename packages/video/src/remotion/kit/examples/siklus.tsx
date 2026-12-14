// "Air bersih kembali ke kolam. Kolam, filter, tanaman, kolam lagi. Begitu terus berputar."
// A cycle diagram that draws itself: arcs with labels, each node pulses when it is named,
// and a turning symbol in the middle on "berputar".
import { AbsoluteFill, interpolate } from 'remotion';

import {
  C,
  clamp,
  FilterIcon,
  FishIcon,
  FlowArrow,
  FONT,
  Heading,
  PlantIcon,
  pop,
  prog,
  Tag,
  useTime,
  useWords,
} from '@aip/kit';

const CX = 540;
const CY = 960;
const R = 300;
const GAP = 24;

const pt = (deg: number, r = R) => {
  const a = (deg * Math.PI) / 180;
  return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r };
};

const NODES = [
  { deg: -90, label: 'Kolam', Icon: FishIcon, word: 'kolam' },
  { deg: 30, label: 'Filter', Icon: FilterIcon, word: 'filter' },
  { deg: 150, label: 'Tanaman', Icon: PlantIcon, word: 'tanaman' },
];

const ARCS = [
  { from: -90, to: 30, label: 'air kotor', color: C.brown },
  { from: 30, to: 150, label: 'nutrisi', color: C.nitrate },
  { from: 150, to: 270, label: 'air bersih', color: C.waterDeep },
];

/** A short bump (1 → 1.15 → 1) each time a node is named. */
const bump = (frame: number, ats: number[]) =>
  ats.reduce(
    (m, start) => Math.max(m, interpolate(frame, [start, start + 6, start + 16], [0, 1, 0], clamp)),
    0,
  ) *
    0.15 +
  1;

export default function Adegan() {
  const { frame, fps } = useTime();
  const at = useWords();
  const named = NODES.map((node) => [0, 1, 2].map((o) => at(node.word, -999, o)));
  const arcStart = Math.max(10, (named[0]![1] ?? 30) - 10);
  const turnAt = at('berputar', 150);
  const center = pop(frame, turnAt, fps, 10);
  const spin = interpolate(frame, [turnAt, turnAt + 60], [0, 360], clamp);

  return (
    <AbsoluteFill>
      <Heading title="Siklusnya berputar terus" />
      <svg width={1080} height={1920} style={{ position: 'absolute' }}>
        <circle data-grup="siklus" cx={CX} cy={CY} r={R + 70} fill="rgba(255,255,255,0.55)" />
        {ARCS.map((arc, i) => {
          const s = pt(arc.from + GAP);
          const e = pt(arc.to - GAP);
          const d = `M${s.x} ${s.y} A${R} ${R} 0 0 1 ${e.x} ${e.y}`;
          const length = (R * Math.PI * (arc.to - arc.from - 2 * GAP)) / 180;
          const p = prog(frame, arcStart + i * 14, arcStart + 18 + i * 14);
          const mid = pt((arc.from + arc.to) / 2);
          return (
            <g key={i}>
              <FlowArrow d={d} length={length} progress={p} color={arc.color} width={18} dashed />
              <Tag
                x={mid.x}
                y={mid.y}
                text={arc.label}
                color={arc.color}
                s={pop(frame, arcStart + 12 + i * 14, fps)}
              />
            </g>
          );
        })}
        <g transform={`translate(${CX} ${CY}) scale(${center}) rotate(${spin})`}>
          <path
            d="M-60 0 A60 60 0 0 1 50 -33"
            stroke={C.leafDark}
            strokeWidth={12}
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M60 0 A60 60 0 0 1 -50 33"
            stroke={C.waterDeep}
            strokeWidth={12}
            fill="none"
            strokeLinecap="round"
          />
          <path d="M38 -56 L66 -30 L34 -20 Z" fill={C.leafDark} />
          <path d="M-38 56 L-66 30 L-34 20 Z" fill={C.waterDeep} />
        </g>
      </svg>
      {NODES.map((node, i) => {
        const p = pt(node.deg);
        const s =
          pop(frame, i * 6, fps) *
          bump(
            frame,
            named[i]!.filter((f) => f > 0),
          );
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: p.x - 100,
              top: p.y - 100,
              width: 200,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              transform: `scale(${s})`,
              fontFamily: FONT,
            }}
          >
            <div
              style={{
                borderRadius: '50%',
                background: C.white,
                padding: 10,
                boxShadow: '0 12px 30px rgba(14,42,59,0.18)',
              }}
            >
              <node.Icon size={180} />
            </div>
            <div
              style={{
                marginTop: -16,
                background: C.ink,
                color: C.white,
                fontSize: 34,
                fontWeight: 800,
                padding: '4px 22px',
                borderRadius: 999,
              }}
            >
              {node.label}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}
