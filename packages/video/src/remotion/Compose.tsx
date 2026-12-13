import type { SmComposeLayout, SmSceneVisual } from '@ai-preneur/shared';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';

import { useFocus } from './Motion';
import { Picture } from './Picture';
import { fitSize, usePalette } from './theme';

/**
 * Perancang Adegan: a `rakit` scene assembled by the Creator — a layout plus elements
 * (picture, label, optional number and note) joined by arrows, lines or signs. The
 * positions come from the layout here, never from the AI, so nothing overlaps or leaves
 * the scene area. Every element appears on its cue (the word that names it).
 */

type Item = SmSceneVisual['items'][number];
type Orientation = 'stack' | 'side';

interface Box {
  cx: number;
  cy: number;
  /** Picture size. */
  size: number;
  orientation: Orientation;
  emphasis?: boolean;
}

interface Link {
  from: number;
  to: number;
  /** Bend (siklus arcs) as a fraction of the distance; 0 = straight. */
  bend?: number;
}

interface Plan {
  boxes: Box[];
  links: Link[];
  /** Signs between elements (rumus): position + text. */
  signs: { x: number; y: number; text: string; after: number }[];
  /** Timeline spine (x, from y, to y). */
  spine?: { x: number; y1: number; y2: number };
  connector: 'panah' | 'garis' | 'tanpa';
}

const W = 1080;
const DEFAULT_CONNECTOR: Record<SmComposeLayout, Plan['connector']> = {
  baris: 'tanpa',
  kolom: 'tanpa',
  grid: 'tanpa',
  siklus: 'panah',
  alur: 'panah',
  pusat: 'garis',
  rumus: 'tanpa',
  'sebelum-sesudah': 'panah',
  timeline: 'tanpa',
};

/** Where every element goes, for a layout and a number of elements. */
function plan(visual: SmSceneVisual, height: number): Plan {
  const layout = visual.layout ?? 'baris';
  const n = visual.items.length;
  const connector = visual.connector ?? DEFAULT_CONNECTOR[layout];
  const mid = height / 2;
  const sequence = (count: number) =>
    Array.from({ length: count - 1 }, (_, i) => ({ from: i, to: i + 1 }));

  switch (layout) {
    case 'baris': {
      const size = Math.min(230, (W - 120) / n - 70);
      const gap = (W - 80) / n;
      return {
        boxes: visual.items.map((_, i) => ({
          cx: 40 + gap * (i + 0.5),
          cy: mid - 40,
          size,
          orientation: 'stack',
        })),
        links: sequence(n),
        signs: [],
        connector,
      };
    }
    case 'kolom': {
      const row = (height - 20) / n;
      const size = Math.min(150, row - 30);
      return {
        boxes: visual.items.map((_, i) => ({
          cx: 150 + size / 2,
          cy: row * (i + 0.5) + 10,
          size,
          orientation: 'side',
        })),
        links: sequence(n),
        signs: [],
        connector,
      };
    }
    case 'grid': {
      const cols = n <= 4 ? 2 : 3;
      const rows = Math.ceil(n / cols);
      const cell = Math.min((W - 80) / cols, height / rows);
      const size = Math.min(220, cell - 110);
      return {
        boxes: visual.items.map((_, i) => {
          const r = Math.floor(i / cols);
          const inRow = Math.min(cols, n - r * cols);
          const c = i % cols;
          return {
            cx: W / 2 + (c - (inRow - 1) / 2) * ((W - 80) / cols),
            cy: (height / rows) * (r + 0.5) - 30,
            size,
            orientation: 'stack' as const,
          };
        }),
        links: [],
        signs: [],
        connector,
      };
    }
    case 'siklus': {
      const size = n <= 4 ? 200 : 160;
      // An ellipse: wider than tall, so labels at the sides have room.
      const rx = W / 2 - size / 2 - 90;
      const ry = height / 2 - size / 2 - 60;
      return {
        boxes: visual.items.map((_, i) => {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
          return {
            cx: W / 2 + Math.cos(angle) * rx,
            cy: mid + Math.sin(angle) * ry - 30,
            size,
            orientation: 'stack' as const,
          };
        }),
        links: [...sequence(n), { from: n - 1, to: 0 }].map((link) => ({ ...link, bend: 0.25 })),
        signs: [],
        connector,
      };
    }
    case 'alur': {
      if (n <= 3) {
        const size = Math.min(220, (W - 120) / n - 110);
        const gap = (W - 80) / n;
        return {
          boxes: visual.items.map((_, i) => ({
            cx: 40 + gap * (i + 0.5),
            cy: mid - 40,
            size,
            orientation: 'stack',
          })),
          links: sequence(n),
          signs: [],
          connector,
        };
      }
      // Snake: first row left → right, second row right → left.
      const perRow = Math.ceil(n / 2);
      const gap = (W - 80) / perRow;
      const size = Math.min(170, gap - 110);
      return {
        boxes: visual.items.map((_, i) => {
          const r = i < perRow ? 0 : 1;
          const c = r === 0 ? i : perRow - 1 - (i - perRow);
          return {
            cx: 40 + gap * (c + 0.5),
            cy: r === 0 ? height * 0.27 : height * 0.72,
            size,
            orientation: 'stack' as const,
          };
        }),
        links: sequence(n),
        signs: [],
        connector,
      };
    }
    case 'pusat': {
      const satellites = n - 1;
      const size = satellites <= 4 ? 165 : 135;
      const rx = W / 2 - size / 2 - 90;
      const ry = height / 2 - size / 2 - 60;
      return {
        boxes: visual.items.map((_, i) => {
          if (i === 0)
            return {
              cx: W / 2,
              cy: mid - 20,
              size: size * 1.35,
              orientation: 'stack' as const,
              emphasis: true,
            };
          const angle = -Math.PI / 2 + ((i - 1) * 2 * Math.PI) / satellites;
          return {
            cx: W / 2 + Math.cos(angle) * rx,
            cy: mid + Math.sin(angle) * ry - 30,
            size,
            orientation: 'stack' as const,
          };
        }),
        links: Array.from({ length: satellites }, (_, i) => ({ from: 0, to: i + 1 })),
        signs: [],
        connector,
      };
    }
    case 'rumus': {
      const slot = (W - 60) / n;
      const size = Math.min(200, slot - 90);
      const operators = visual.operators ?? [];
      return {
        boxes: visual.items.map((_, i) => ({
          cx: 30 + slot * (i + 0.5),
          cy: mid - 40,
          size: i === n - 1 ? size * 1.15 : size,
          orientation: 'stack',
          emphasis: i === n - 1,
        })),
        links: [],
        signs: Array.from({ length: n - 1 }, (_, i) => ({
          x: 30 + slot * (i + 1),
          y: mid - 40,
          text: operators[i] ?? (i === n - 2 ? '=' : '+'),
          after: i,
        })),
        connector: 'tanpa',
      };
    }
    case 'sebelum-sesudah': {
      const size = 250;
      return {
        boxes: [0, 1].map((i) => ({
          cx: i === 0 ? W * 0.26 : W * 0.74,
          cy: mid - 40,
          size,
          orientation: 'stack' as const,
          emphasis: i === 1,
        })),
        links: [{ from: 0, to: 1 }],
        signs: [],
        connector,
      };
    }
    case 'timeline': {
      const row = (height - 20) / n;
      const size = Math.min(130, row - 40);
      return {
        boxes: visual.items.map((_, i) => ({
          cx: 230 + size / 2,
          cy: row * (i + 0.5) + 10,
          size,
          orientation: 'side',
        })),
        links: [],
        signs: [],
        spine: { x: 150, y1: row * 0.5 + 10, y2: row * (n - 0.5) + 10 },
        connector: 'tanpa',
      };
    }
  }
}

function useAppear(at: number): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping: 12, stiffness: 150, mass: 0.8 } });
}

function Element({ item, box, at, index }: { item: Item; box: Box; at: number; index: number }) {
  const palette = usePalette();
  const progress = useAppear(at);
  const focus = useFocus(index + 1);
  const note = item.note ?? '';
  const number =
    item.value === undefined ? null : new Intl.NumberFormat('id-ID').format(item.value);
  const labelWidth = box.orientation === 'side' ? W - box.cx - box.size / 2 - 120 : box.size + 130;
  const picture = (
    <div style={{ position: 'relative' }}>
      <Picture name={item.icon} size={box.size} fallback={item.label} />
      {number && (
        <div
          style={{
            position: 'absolute',
            right: -18,
            top: -14,
            minWidth: 70,
            padding: '6px 14px',
            borderRadius: 999,
            background: palette.accent,
            color: palette.from,
            fontSize: 34,
            fontWeight: 800,
            textAlign: 'center',
          }}
        >
          {number}
        </div>
      )}
    </div>
  );
  const text = (
    <div
      style={{
        width: labelWidth,
        display: 'flex',
        flexDirection: 'column',
        alignItems: box.orientation === 'side' ? 'flex-start' : 'center',
        gap: 8,
      }}
    >
      {note && (
        <span
          style={{
            padding: '4px 16px',
            borderRadius: 999,
            background: palette.card,
            color: palette.accent,
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          {note}
        </span>
      )}
      {/* Without a picture the badge already shows the label. */}
      {item.icon && (
        <span
          style={{
            color: palette.text,
            fontSize: fitSize(
              item.label,
              box.orientation === 'side' ? 52 : box.emphasis ? 48 : 42,
              30,
            ),
            fontWeight: 800,
            lineHeight: 1.15,
            textAlign: box.orientation === 'side' ? 'left' : 'center',
          }}
        >
          {item.label}
        </span>
      )}
    </div>
  );
  const side = box.orientation === 'side';
  return (
    <div
      key={index}
      style={{
        position: 'absolute',
        left: side ? box.cx - box.size / 2 : box.cx - labelWidth / 2,
        top: side ? box.cy - box.size / 2 : box.cy - box.size / 2,
        width: side ? undefined : labelWidth,
        display: 'flex',
        flexDirection: side ? 'row' : 'column',
        alignItems: 'center',
        gap: side ? 36 : 14,
        opacity: Math.min(1, progress * 1.5) * focus.opacity,
        transform: `scale(${(0.6 + 0.4 * Math.min(progress, 1.2)) * focus.scale})`,
        transformOrigin: side ? `${box.size / 2}px 50%` : '50% 30%',
      }}
    >
      {picture}
      {text}
    </div>
  );
}

/** A joining line/arrow that draws itself when its target appears. */
function Connector({
  a,
  b,
  link,
  at,
  arrow,
  dashed,
}: {
  a: Box;
  b: Box;
  link: Link;
  at: number;
  arrow: boolean;
  dashed: boolean;
}) {
  const palette = usePalette();
  const frame = useCurrentFrame();
  const progress = Math.min(1, Math.max(0, (frame - at + 6) / 14));
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const distance = Math.hypot(dx, dy) || 1;
  const ux = dx / distance;
  const uy = dy / distance;
  // Start/stop outside the pictures, and below the label of a stacked element.
  const LABEL = 70;
  const padA = a.size / 2 + 26 + (a.orientation === 'stack' && uy > 0.4 ? LABEL * uy : 0);
  const padB = b.size / 2 + 30 + (b.orientation === 'stack' && uy < -0.4 ? -LABEL * uy : 0);
  const x1 = a.cx + ux * padA;
  const y1 = a.cy + uy * padA;
  const x2 = b.cx - ux * padB;
  const y2 = b.cy - uy * padB;
  const bend = link.bend ?? 0;
  const mx = (x1 + x2) / 2 + uy * distance * bend;
  const my = (y1 + y2) / 2 - ux * distance * bend;
  const path = bend ? `M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}` : `M${x1} ${y1} L${x2} ${y2}`;
  const length = distance * (1 + Math.abs(bend));
  // Arrow head along the end tangent.
  const tx = bend ? x2 - mx : x2 - x1;
  const ty = bend ? y2 - my : y2 - y1;
  const tl = Math.hypot(tx, ty) || 1;
  const hx = tx / tl;
  const hy = ty / tl;
  const head = `M${x2 - hx * 26 - hy * 18} ${y2 - hy * 26 + hx * 18} L${x2} ${y2} L${x2 - hx * 26 + hy * 18} ${y2 - hy * 26 - hx * 18}`;
  if (distance < a.size / 2 + b.size / 2 + 60) return null;
  return (
    <g>
      <path
        d={path}
        stroke={palette.accent}
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={dashed ? '4 22' : length}
        strokeDashoffset={dashed ? 0 : length * (1 - progress)}
        opacity={dashed ? progress : 1}
      />
      {arrow && progress > 0.9 && (
        <path
          d={head}
          stroke={palette.accent}
          strokeWidth={9}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </g>
  );
}

function Sign({ x, y, text, at }: { x: number; y: number; text: string; at: number }) {
  const palette = usePalette();
  const progress = useAppear(at);
  return (
    <div
      style={{
        position: 'absolute',
        left: x - 45,
        top: y - 45,
        width: 90,
        height: 90,
        borderRadius: '50%',
        background: palette.accent,
        color: palette.from,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 60,
        fontWeight: 800,
        transform: `scale(${progress})`,
      }}
    >
      {text}
    </div>
  );
}

export function ComposeScene({
  visual,
  cues,
  height,
}: {
  visual: SmSceneVisual;
  cues: number[];
  height: number;
  word?: string;
}) {
  const palette = usePalette();
  const frame = useCurrentFrame();
  const layout = plan(visual, height);
  const items =
    visual.layout === 'sebelum-sesudah'
      ? visual.items.map((item, index) => ({
          ...item,
          note: item.note ?? (index === 0 ? 'Sebelum' : 'Sesudah'),
        }))
      : visual.items;
  const cue = (index: number) => cues[index + 1] ?? cues[0] ?? 0;
  const spineProgress = Math.min(1, Math.max(0, (frame - (cues[0] ?? 0)) / 30));
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <svg width={W} height={height} style={{ position: 'absolute', inset: 0 }}>
        {layout.spine && (
          <line
            x1={layout.spine.x}
            y1={layout.spine.y1}
            x2={layout.spine.x}
            y2={layout.spine.y1 + (layout.spine.y2 - layout.spine.y1) * spineProgress}
            stroke={palette.accent}
            strokeWidth={10}
            strokeLinecap="round"
          />
        )}
        {layout.spine &&
          layout.boxes.map((box, index) => (
            <circle
              key={index}
              cx={layout.spine!.x}
              cy={box.cy}
              r={frame >= cue(index) ? 20 : 0}
              fill={palette.accent}
              stroke={palette.from}
              strokeWidth={6}
            />
          ))}
        {layout.connector !== 'tanpa' &&
          layout.links.map((link, index) => {
            const a = layout.boxes[link.from];
            const b = layout.boxes[link.to];
            if (!a || !b) return null;
            return (
              <Connector
                key={index}
                a={a}
                b={b}
                link={link}
                at={cue(link.to)}
                arrow={layout.connector === 'panah'}
                dashed={layout.connector === 'garis'}
              />
            );
          })}
      </svg>
      {layout.signs.map((sign, index) => (
        <Sign key={index} x={sign.x} y={sign.y} text={sign.text} at={cue(sign.after + 1) - 6} />
      ))}
      {items.map((item, index) => {
        const box = layout.boxes[index];
        return box ? (
          <Element key={index} item={item} box={box} at={cue(index)} index={index} />
        ) : null;
      })}
    </div>
  );
}
