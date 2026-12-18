// "Air kolam dipompa naik ke rak tanaman. Akar menyaring kotorannya, lalu air bersih turun lagi ke kolam."
// Objects that are connected: tub → pump → pipe up to the rack → back down to the tub.
// The water travels along the pipes at the spoken words, the plants grow as they are fed,
// and the tub clears — one system in one group (data-grup), not loose icons.
import { AbsoluteFill } from 'remotion';

import {
  C,
  Heading,
  Pipa,
  Pompa,
  pop,
  prog,
  RakTanaman,
  Tag,
  useTime,
  useWords,
  Wadah,
} from '@aip/kit';

export default function Adegan() {
  const { frame, fps } = useTime();
  const at = useWords();
  const pompaAt = at('dipompa', 20);
  const rakAt = at('rak', 60);
  const akarAt = at('akar', 100);
  const bersihAt = at('bersih', 150);

  const naik = prog(frame, pompaAt, rakAt + 10);
  const tumbuh = prog(frame, rakAt, akarAt + 40);
  const turun = prog(frame, bersihAt - 10, bersihAt + 20);
  const keruh = 0.8 * (1 - prog(frame, bersihAt, bersihAt + 40));

  return (
    <AbsoluteFill>
      <Heading title="Air berputar, tanaman tumbuh" />
      <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{ position: 'absolute' }}>
        <g data-grup="sistem">
          <Pipa
            titik={[
              [500, 1330],
              [730, 1330],
            ]}
            isi={prog(frame, pompaAt - 10, pompaAt + 5)}
            warna="#7FA6A0"
          />
          <Pipa
            titik={[
              [930, 1290],
              [930, 820],
              [790, 820],
            ]}
            isi={naik}
            warna="#7FA6A0"
          />
          <RakTanaman x={530} y={1100} w={560} tingkat={2} isi={4} tumbuh={tumbuh} air={naik} />
          <Pipa
            titik={[
              [300, 1090],
              [300, 1200],
            ]}
            isi={turun}
          />
          <Wadah x={300} y={1420} w={420} jenis="bak" air={0.7} keruh={keruh} />
          <Pompa x={810} y={1420} nyala={prog(frame, pompaAt - 5, pompaAt + 5)} />
          <Tag
            x={600}
            y={1150}
            text="Akar menyaring"
            color={C.leafDark}
            s={pop(frame, akarAt, fps)}
          />
        </g>
      </svg>
    </AbsoluteFill>
  );
}
