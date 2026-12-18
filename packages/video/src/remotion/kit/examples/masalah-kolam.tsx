// "Masalah kolam ikan itu kotoran dan sisa pakan, yang bikin air beracun karena amonia."
// The pond fills with droppings and leftover feed, the water turns murky, ammonia bubbles
// rise and a warning stamps in — the problem happens in front of the viewer.
import { AbsoluteFill } from 'remotion';

import {
  C,
  Card,
  Fish,
  Heading,
  Molecule,
  pop,
  prog,
  Tank,
  useTime,
  useWords,
  WarningIcon,
} from '@aip/kit';

const TW = 900;
const TH = 760;

export default function Adegan() {
  const { frame, fps } = useTime();
  const at = useWords();
  const kotoranAt = at('kotoran', 25);
  const sisaAt = at('sisa', 50);
  const racunAt = at('beracun', 110);
  const amoniaAt = at('amonia', 150);

  const murky = prog(frame, kotoranAt, racunAt + 20) * 0.8;
  const warn = pop(frame, racunAt - 3, fps, 9);
  const fishes = [
    {
      y: 300,
      speed: 3.2,
      off: 0,
      size: 1.6,
      flip: false,
      color: C.fishOrange,
      dark: C.fishOrangeDark,
    },
    { y: 450, speed: 2.4, off: 520, size: 1.3, flip: true, color: C.fishBlue, dark: '#3A55D6' },
    { y: 560, speed: 2.8, off: 260, size: 1.1, flip: false, color: '#FF6FA8', dark: '#D94C86' },
  ];

  return (
    <AbsoluteFill>
      <Heading step="MASALAHNYA" title="Kotoran & sisa pakan" />
      <svg width={1080} height={1920} style={{ position: 'absolute' }}>
        <Tank id="tank-masalah" x={90} y={560} w={TW} h={TH} murky={murky}>
          {fishes.map((f, i) => {
            const travel = (frame * f.speed + f.off) % (TW + 240);
            const x = f.flip ? TW + 120 - travel : travel - 120;
            return (
              <Fish
                key={i}
                x={x}
                y={f.y}
                size={f.size}
                flip={f.flip}
                color={f.color}
                dark={f.dark}
                phase={i * 13}
              />
            );
          })}
          {[200, 380, 560, 720].map((x, i) => {
            const start = kotoranAt + i * 5;
            if (frame < start) return null;
            return (
              <ellipse
                key={`k${i}`}
                cx={x}
                cy={420 + prog(frame, start, start + 45) * 280}
                rx={14}
                ry={10}
                fill={C.dirt}
              />
            );
          })}
          {Array.from({ length: 10 }).map((_, i) => {
            const start = sisaAt - 8 + i * 3;
            if (frame < start) return null;
            return (
              <circle
                key={`p${i}`}
                cx={110 + i * 78}
                cy={30 + prog(frame, start, start + 50) * 680}
                r={11}
                fill="#B07A3E"
              />
            );
          })}
          {[170, 330, 480, 640, 780].map((x, i) => {
            const start = amoniaAt + i * 5;
            if (frame < start) return null;
            const s = pop(frame, start, fps);
            const y = 640 - (frame - start) * 1.4 - i * 20;
            return (
              <Molecule
                key={`m${i}`}
                x={x + Math.sin((frame + i * 15) / 14) * 16}
                y={Math.max(y, 130 + i * 18)}
                t={0}
                r={44 * s}
              />
            );
          })}
        </Tank>
      </svg>
      <div
        style={{
          position: 'absolute',
          top: 620,
          right: 60,
          transform: `scale(${warn}) rotate(-5deg)`,
          transformOrigin: 'right top',
        }}
      >
        <Card
          tempel
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            padding: '16px 30px',
            border: `6px solid ${C.ammonia}`,
          }}
        >
          <WarningIcon size={70} />
          <div style={{ fontSize: 44, fontWeight: 800, color: C.ammonia }}>Air beracun!</div>
        </Card>
      </div>
    </AbsoluteFill>
  );
}
