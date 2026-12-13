import { Img, useCurrentFrame } from 'remotion';

import { MOTIF_TILES } from './theme';

/** Background motif layer (faint, drifting); nothing without a motif. */
export function Motif({ src, still = false }: { src: string | null; still?: boolean }) {
  const frame = useCurrentFrame();
  if (!src) return null;
  // ±9 px per second, never wrapping (no visible jump).
  const drift = still ? 0 : frame * 0.3;
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {MOTIF_TILES.map((tile, index) => (
        <Img
          key={index}
          src={src}
          style={{
            position: 'absolute',
            left: tile.x,
            top: tile.y - drift,
            width: tile.size,
            height: tile.size,
            opacity: tile.opacity,
            transform: `rotate(${tile.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}
