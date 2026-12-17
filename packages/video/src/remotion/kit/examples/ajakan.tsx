// "Biar nggak lupa, simpan video ini, bagikan ke temanmu yang punya kolam, dan ikuti untuk tips berikutnya."
// The closing screen: one picture of the topic up top (kit objects, not a pasted icon), and
// the call-to-action row in its own area below — each button pops in at its word and acts
// (bookmark fills, plane flies off, follow button pulses).
import { AbsoluteFill } from 'remotion';

import { Ajakan, Fish, Heading, pop, Tanaman, useTime, useWords, Wadah } from '@aip/kit';

export default function Adegan() {
  const { frame, fps } = useTime();
  const at = useWords();
  const s = pop(frame, 4, fps, 14);
  return (
    <AbsoluteFill>
      <Heading title="Simpan & bagikan" />
      <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{ position: 'absolute' }}>
        <g data-grup="kolam" transform={`translate(540 940) scale(${s}) translate(-540 -940)`}>
          <circle cx={540} cy={760} r={300} fill="#ffffff" opacity={0.55} />
          <Tanaman x={400} y={700} jenis="sayur" s={0.9} />
          <Tanaman x={680} y={700} jenis="buah" s={0.75} phase={20} />
          <Wadah x={540} y={960} w={520} jenis="bak" air={0.75} />
          <Fish x={470} y={870} size={1.1} phase={0} />
          <Fish x={620} y={900} size={0.9} flip phase={30} />
        </g>
      </svg>
      <Ajakan
        top={1100}
        items={[
          { jenis: 'simpan', at: at('simpan', 30) },
          { jenis: 'bagikan', at: at('bagikan', 60) },
          { jenis: 'ikuti', at: at('ikuti', 100) },
        ]}
      />
    </AbsoluteFill>
  );
}
