// Hook — "Mau panen ikan dan sayur sekaligus, dengan air super hemat? Kenalan sama biorasponik!"
// Three pictures pop in as their words are said, then merge into one whole system and the
// question gives way to the big title.
import { AbsoluteFill, interpolate } from 'remotion';

import {
  C,
  clamp,
  DropIcon,
  Fish,
  FONT,
  MiniSystem,
  Plant,
  pop,
  prog,
  usePalette,
  useTime,
  useWords,
} from '@aip/kit';

export default function Adegan() {
  const { frame, fps } = useTime();
  const at = useWords();
  const palette = usePalette();
  const ikanAt = at('ikan', 20);
  const sayurAt = at('sayur', 40);
  const airAt = at('air', 65);
  const mergeAt = at('kenalan', 110);
  const titleAt = at('biorasponik', 140);

  // The first picture is already there on frame 0.
  const sFish = pop(frame, Math.min(ikanAt - 4, -8), fps);
  const sPlant = pop(frame, sayurAt - 4, fps);
  const sDrop = pop(frame, airAt - 4, fps);
  const merge = prog(frame, mergeAt, mergeAt + 16);
  const sSystem = pop(frame, mergeAt + 8, fps);
  const sTitle = pop(frame, titleAt - 3, fps, 9);
  // On screen from frame 0: the feed shows the first frame.
  const question = interpolate(frame, [titleAt - 6, titleAt], [1, 0], clamp);
  const toC = (v: number, c: number) => interpolate(merge, [0, 1], [v, c]);

  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <div
        style={{
          position: 'absolute',
          top: 320,
          width: '100%',
          textAlign: 'center',
          fontSize: 72,
          fontWeight: 800,
          color: palette.text,
          opacity: question,
        }}
      >
        Ikan + sayur + hemat air?
      </div>
      <div
        style={{
          position: 'absolute',
          top: 250,
          width: '100%',
          textAlign: 'center',
          transform: `scale(${sTitle})`,
          opacity: Math.min(1, sTitle * 1.5),
        }}
      >
        <div style={{ fontSize: 64, fontWeight: 800, color: palette.text }}>APA ITU</div>
        <div style={{ fontSize: 112, fontWeight: 800, lineHeight: 1, color: palette.accent }}>
          BIORASPONIK?
        </div>
      </div>
      <svg width={1080} height={1920} style={{ position: 'absolute' }}>
        <g data-grup="tiga-bahan" opacity={1 - merge}>
          <g
            data-benda="lingkaran gambar"
            transform={`translate(${toC(290, 540)} ${toC(820, 950)}) scale(${sFish})`}
          >
            <circle r={170} fill={C.white} />
            <circle r={150} fill="#DDF5FF" />
            <Fish x={0} y={0} size={2.3} />
          </g>
          <g
            data-benda="lingkaran gambar"
            transform={`translate(${toC(790, 540)} ${toC(820, 950)}) scale(${sPlant})`}
          >
            <circle r={170} fill={C.white} />
            <circle r={150} fill="#E2F8E6" />
            <Plant x={0} y={100} growth={1} />
          </g>
          <g
            data-benda="lingkaran gambar"
            transform={`translate(${toC(540, 540)} ${toC(1170, 950)}) scale(${sDrop})`}
          >
            <circle r={170} fill={C.white} />
            <g transform="translate(-150 -150)">
              <DropIcon size={300} />
            </g>
          </g>
        </g>
        <g
          data-grup="sistem"
          transform={`translate(540 950) scale(${sSystem}) translate(-540 -950)`}
          opacity={Math.min(1, sSystem)}
        >
          <circle cx={540} cy={950} r={400} fill={C.white} opacity={0.6} />
          <MiniSystem
            id="hook"
            growth={prog(frame, mergeAt + 8, mergeAt + 50)}
            flowAt={mergeAt + 15}
          />
        </g>
      </svg>
    </AbsoluteFill>
  );
}
