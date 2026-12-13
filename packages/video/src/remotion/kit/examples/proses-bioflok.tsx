// "Bioflok mengatasinya. Mikroba baik, dibantu oksigen dari aerator, mengurai limbah lalu
// menggumpal jadi flok, yang bisa dimakan ikan."
// A process shown step by step: microbes appear, the aerator bubbles, waste shrinks away,
// microbes gather into flocs, the fish eat them and the water clears.
import { AbsoluteFill, interpolate } from 'remotion';

import {
  Aerator,
  Bacterium,
  C,
  Card,
  clamp,
  Fish,
  Flok,
  FlokIcon,
  Heading,
  pop,
  prog,
  Tank,
  useTime,
  useWords,
} from '@aip/kit';

const TW = 900;
const TH = 760;
const MICROBES = [
  { x: 150, y: 220 },
  { x: 700, y: 180 },
  { x: 260, y: 520 },
  { x: 600, y: 470 },
  { x: 780, y: 600 },
  { x: 420, y: 330 },
];
const FLOKS = [
  { x: 250, y: 360 },
  { x: 520, y: 260 },
  { x: 680, y: 430 },
];
const WASTE = [130, 230, 330, 470, 560, 660, 760];

export default function Adegan() {
  const { frame, fps } = useTime();
  const at = useWords();
  const mikrobaAt = at('mikroba', 25);
  const aeratorAt = at('aerator', 70);
  const uraiAt = at('mengurai', 110);
  const gumpalAt = at('menggumpal', 150);
  const makanAt = at('dimakan', 220);

  const decompose = prog(frame, uraiAt, uraiAt + 30);
  const clump = prog(frame, gumpalAt, gumpalAt + 20);
  const murky = interpolate(frame, [uraiAt, gumpalAt + 30], [0.7, 0.15], clamp);
  const badge = pop(frame, gumpalAt + 25, fps, 10);

  return (
    <AbsoluteFill>
      <Heading step="1 · BIOFLOK" title="Mikroba mengurai limbah" />
      <svg width={1080} height={1920} style={{ position: 'absolute' }}>
        <Tank id="tank-bioflok" x={90} y={560} w={TW} h={TH} murky={murky}>
          <Aerator
            x={450}
            y={TH - 45}
            h={TH - 120}
            on={prog(frame, aeratorAt - 6, aeratorAt + 6)}
          />
          {WASTE.map((x, i) => (
            <ellipse
              key={i}
              cx={x}
              cy={TH - 60 - (i % 2) * 14}
              rx={14 * (1 - decompose)}
              ry={10 * (1 - decompose)}
              fill={C.dirt}
            />
          ))}
          <Fish x={((frame * 2.6) % (TW + 240)) - 120} y={150} size={1.4} />
          <Fish
            x={TW + 120 - ((frame * 2 + 400) % (TW + 240))}
            y={600}
            size={1.2}
            flip
            color={C.fishBlue}
            dark="#3A55D6"
            phase={9}
          />
          {MICROBES.map((m, i) => {
            const target = FLOKS[i % FLOKS.length]!;
            const x = interpolate(clump, [0, 1], [m.x, target.x]);
            const y = interpolate(clump, [0, 1], [m.y, target.y]);
            const s = pop(frame, mikrobaAt + i * 4, fps) * (1 - clump);
            return <Bacterium key={i} x={x} y={y} size={0.65} scale={s} phase={i * 17} />;
          })}
          {FLOKS.map((f, i) => {
            const grow = pop(frame, gumpalAt + 12 + i * 4, fps);
            const eaten = 1 - prog(frame, makanAt + i * 10, makanAt + i * 10 + 12);
            return <Flok key={i} x={f.x} y={f.y} s={grow * eaten * 1.7} phase={i} />;
          })}
        </Tank>
      </svg>
      <div
        style={{
          position: 'absolute',
          top: 1330,
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          transform: `scale(${badge})`,
        }}
      >
        <Card style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '10px 30px' }}>
          <FlokIcon size={90} />
          <div style={{ fontSize: 40, fontWeight: 800, color: C.brown }}>FLOK = pakan tambahan</div>
        </Card>
      </div>
    </AbsoluteFill>
  );
}
