import { useCurrentFrame } from 'remotion';

import { prog } from './anim';
import { FlowArrow } from './Bits';
import { C } from './colors';
import { Fish } from './Fish';
import { Aerator, Filter } from './Parts';
import { Plant } from './Plant';
import { Tank } from './Tank';

/**
 * A whole fish + plant system (pond with aerator, filter, plant bed, water flowing round),
 * SVG, drawn in x 190–900, y 700–1200. `growth` 0–1 grows the plants; the water starts
 * flowing at frame `flowAt`.
 */
export function MiniSystem({
  id,
  growth,
  flowAt = 0,
}: {
  id: string;
  growth: number;
  flowAt?: number;
}) {
  const frame = useCurrentFrame();
  const f1 = prog(frame, flowAt, flowAt + 20);
  const f2 = prog(frame, flowAt + 12, flowAt + 32);
  const f3 = prog(frame, flowAt + 24, flowAt + 44);
  return (
    <g data-benda="sistem">
      <FlowArrow d="M610 1110 H660" length={50} progress={f1} color={C.brown} width={18} dashed />
      <FlowArrow
        d="M850 960 H900 V740 H830"
        length={360}
        progress={f2}
        color={C.nitrate}
        width={18}
        dashed
      />
      <FlowArrow
        d="M250 760 H190 V1000 H230"
        length={340}
        progress={f3}
        color={C.water}
        width={18}
        dashed
      />
      <rect
        x={250}
        y={700}
        width={580}
        height={120}
        rx={22}
        fill="rgba(201,119,74,0.3)"
        stroke={C.pebble}
        strokeWidth={7}
      />
      {[320, 420, 520, 620, 720, 790].map((x, i) => (
        <Plant key={i} x={x} y={720} growth={growth} roots={growth} scale={0.7} phase={i * 6} />
      ))}
      <Tank id={`${id}-tank`} x={230} y={900} w={380} h={300}>
        <Aerator x={300} y={270} h={200} on={1} spread={20} />
        <Fish x={((frame * 3) % 480) - 50} y={150} size={0.9} />
        <Fish
          x={380 - ((frame * 2 + 200) % 480)}
          y={210}
          size={0.75}
          flip
          color={C.fishBlue}
          dark="#3A55D6"
        />
      </Tank>
      <Filter x={660} y={940} w={190} h={260} sediment={0.5} dirty={0.2} />
    </g>
  );
}
