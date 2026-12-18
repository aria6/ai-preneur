import { AbsoluteFill, random, useCurrentFrame } from 'remotion';

import { C } from './colors';

const wrap = (value: number, size: number) => ((value % size) + size) % size;

/**
 * A full-screen setting for a scene that needs one (instead of the video's own background):
 * `bawah-air` (under water: light rays, rising bubbles, sand), `langit` (sky, sun, clouds),
 * `kebun` (sky over green hills, swaying grass), `malam` (night, stars, moon). Put it
 * first in the scene; everything else draws on top. Captions still sit at y ≥ 1440.
 */
export function Suasana({ jenis }: { jenis: 'bawah-air' | 'langit' | 'kebun' | 'malam' }) {
  const frame = useCurrentFrame();
  if (jenis === 'bawah-air')
    return (
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, ${C.waterLight}, ${C.water} 45%, ${C.waterDeep})`,
        }}
      >
        <svg width={1080} height={1920} style={{ position: 'absolute' }}>
          {[160, 420, 700, 930].map((x, i) => (
            <polygon
              key={i}
              points={`${x - 40},0 ${x + 40},0 ${x + 200 + Math.sin((frame + i * 40) / 50) * 60},1920 ${x - 120 + Math.sin((frame + i * 40) / 50) * 60},1920`}
              fill="#ffffff"
              opacity={0.07 + 0.03 * Math.sin(frame / 30 + i)}
            />
          ))}
          {Array.from({ length: 16 }).map((_, i) => {
            const r = 6 + random(`sa-${i}`) * 12;
            const y =
              1900 - wrap(frame * (1.6 + random(`sb-${i}`)) + random(`sc-${i}`) * 2000, 2000);
            const x = random(`sd-${i}`) * 1080 + Math.sin((frame + i * 30) / 25) * 12;
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={r}
                fill="none"
                stroke="#ffffff"
                strokeWidth={3}
                opacity={0.45}
              />
            );
          })}
          <path
            d={`M0 1780 Q 270 ${1740 + Math.sin(frame / 60) * 6} 540 1770 T 1080 1760 V 1920 H 0 Z`}
            fill="#E8C98A"
          />
        </svg>
      </AbsoluteFill>
    );
  if (jenis === 'malam')
    return (
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, #0B1026, #1E2A5A)' }}>
        <svg width={1080} height={1920} style={{ position: 'absolute' }}>
          {Array.from({ length: 40 }).map((_, i) => (
            <circle
              key={i}
              cx={random(`st-x-${i}`) * 1080}
              cy={random(`st-y-${i}`) * 1400}
              r={1.5 + random(`st-r-${i}`) * 3}
              fill="#ffffff"
              opacity={0.4 + 0.6 * Math.abs(Math.sin(frame / 20 + i))}
            />
          ))}
          <circle cx={840} cy={300} r={90} fill="#FFF4C2" />
          <circle cx={875} cy={280} r={80} fill="#1A2450" />
        </svg>
      </AbsoluteFill>
    );
  const hills = jenis === 'kebun';
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, #8FD8FF, #DFF6FF)' }}>
      <svg width={1080} height={1920} style={{ position: 'absolute' }}>
        <circle cx={860} cy={260} r={95 + Math.sin(frame / 25) * 4} fill={C.yellow} />
        <circle cx={860} cy={260} r={130} fill={C.yellow} opacity={0.25} />
        {Array.from({ length: 4 }).map((_, i) => {
          const x = wrap(frame * (0.5 + i * 0.15) + i * 400, 1500) - 250;
          const y = 200 + i * 230;
          return (
            <g key={i} transform={`translate(${x} ${y}) scale(${1 + (i % 2) * 0.4})`} opacity={0.9}>
              <ellipse cx={0} cy={0} rx={110} ry={44} fill="#ffffff" />
              <ellipse cx={-60} cy={10} rx={70} ry={34} fill="#ffffff" />
              <ellipse cx={55} cy={12} rx={80} ry={32} fill="#ffffff" />
            </g>
          );
        })}
        {hills && (
          <>
            <path d="M0 1250 Q 300 1120 620 1230 T 1080 1180 V 1920 H 0 Z" fill="#8BD45E" />
            <path d="M0 1380 Q 360 1280 700 1370 T 1080 1340 V 1920 H 0 Z" fill={C.leaf} />
            {Array.from({ length: 30 }).map((_, i) => {
              const x = 20 + i * 36;
              const sway = Math.sin((frame + i * 9) / 18) * 8;
              return (
                <path
                  key={i}
                  d={`M${x} 1420 Q ${x + sway} 1395 ${x + sway * 1.6} 1372`}
                  stroke={C.leafDark}
                  strokeWidth={5}
                  fill="none"
                  strokeLinecap="round"
                />
              );
            })}
          </>
        )}
      </svg>
    </AbsoluteFill>
  );
}
