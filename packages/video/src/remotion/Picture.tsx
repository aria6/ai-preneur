import { Img, useCurrentFrame } from 'remotion';

import { hasIllustration, Illustration } from './Illustration';
import { usePalette, usePictures } from './theme';

/**
 * A picture of the library: a built-in illustration or an AI-drawn one (same flat style,
 * gently floating). Without a picture: the word itself on a round badge — never a wrong
 * picture.
 */
export function Picture({
  name,
  size,
  fallback = '',
}: {
  name: string | null | undefined;
  size: number;
  /** Shown when there is no picture. */
  fallback?: string;
}) {
  const frame = useCurrentFrame();
  const pictures = usePictures();
  const t = (frame % 90) / 90;
  if (name && hasIllustration(name)) return <Illustration name={name} size={size} t={t} />;
  const uri = name ? pictures[name] : undefined;
  if (uri) {
    const bob = Math.sin(t * Math.PI * 2) * size * 0.015;
    return (
      <div style={{ width: size, height: size, position: 'relative' }}>
        <Img
          src={uri}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            transform: `translateY(${bob}px)`,
          }}
        />
      </div>
    );
  }
  return <WordBadge text={fallback} size={size} />;
}

/** The screen's key word in a big circle (used when no picture fits). */
function WordBadge({ text, size }: { text: string; size: number }) {
  const palette = usePalette();
  const word = text.trim().split(/\s+/).slice(0, 2).join(' ');
  const font = Math.min(size * 0.28, (size * 1.5) / Math.max(4, word.length));
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: `radial-gradient(circle at 35% 30%, ${palette.accent}, ${palette.accent}cc)`,
        boxShadow: `0 ${size * 0.04}px 0 rgba(0,0,0,0.18)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: size * 0.12,
        color: palette.from,
        fontSize: font,
        fontWeight: 800,
        lineHeight: 1.05,
      }}
    >
      {word}
    </div>
  );
}
