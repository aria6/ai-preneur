// "Banyak pemula bingung: pakan apa, berapa kali sehari? Padahal kuncinya cuma dua: pakan
// cukup, dan air tetap bersih."
// A layout with <Panggung>: a thought bubble in the top slot, then two answer cards side by
// side — every main object has its own slot, so nothing runs into anything.
import type { ReactNode } from 'react';
import { AbsoluteFill } from 'remotion';

import {
  C,
  Card,
  CheckBadge,
  DropIcon,
  FeedIcon,
  Gelembung,
  Heading,
  Panggung,
  pop,
  useSlot,
  useTime,
  useWords,
} from '@aip/kit';

/** One answer: icon, word, tick — centered in its slot. */
function Jawaban({ at, icon, label }: { at: number; icon: ReactNode; label: string }) {
  const { frame, fps } = useTime();
  const slot = useSlot();
  const s = pop(frame, at, fps);
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transform: `scale(${s})`,
      }}
    >
      <Card
        style={{
          width: slot.w - 20,
          padding: '28px 20px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
        }}
      >
        {icon}
        <div style={{ fontSize: 46, fontWeight: 800, color: C.waterDeep }}>{label}</div>
        <div style={{ transform: `scale(${pop(frame, at + 10, fps, 8)})` }}>
          <CheckBadge size={64} />
        </div>
      </Card>
    </div>
  );
}

export default function Adegan() {
  const { frame, fps } = useTime();
  const at = useWords();
  const bingung = pop(frame, at('bingung', 10) - 4, fps, 10);
  const pakanAt = at('pakan', 80, 1);
  const airAt = at('air', 110);
  return (
    <AbsoluteFill>
      <Heading title="Kuncinya cuma dua" />
      <Panggung susunan="1+2">
        <Gelembung jenis="pikir" teks="Pakan apa? Berapa kali sehari?" s={bingung} />
        <Jawaban at={pakanAt} icon={<FeedIcon size={150} />} label="Pakan cukup" />
        <Jawaban at={airAt} icon={<DropIcon size={150} />} label="Air bersih" />
      </Panggung>
    </AbsoluteFill>
  );
}
