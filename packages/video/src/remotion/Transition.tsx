import type { ReactNode } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

import { usePalette } from './theme';

const ease = (t: number) => 1 - (1 - t) ** 2;

// ---- Screen transitions -----------------------------------------------------------------

export const TRANSITIONS = ['geser', 'zoom', 'sapu'] as const;
export type Transition = (typeof TRANSITIONS)[number];

/** Frames of the move out at the end of a screen and the move in at the start of the next. */
const OUT = 7;
const IN = 9;

/**
 * Wraps one screen: it moves in (unless it is the first) and moves out (unless it is the
 * last), each screen in the kind of its own index so cuts don't all look the same. A
 * `sapu` cut also sweeps a colored panel across, half on each side of the cut.
 */
export function ScreenTransition({
  kind,
  nextKind,
  first,
  last,
  duration,
  children,
}: {
  kind: Transition;
  nextKind: Transition;
  first: boolean;
  last: boolean;
  duration: number;
  children: ReactNode;
}) {
  const frame = useCurrentFrame();
  const palette = usePalette();
  const inP = first ? 1 : interpolate(frame, [0, IN], [0, 1], { extrapolateRight: 'clamp' });
  const outP = last
    ? 0
    : interpolate(frame, [duration - OUT, duration], [0, 1], { extrapolateLeft: 'clamp' });
  const easeIn = ease(inP);
  const easeOut = outP * outP;
  let transform = '';
  let opacity = 1;
  if (kind === 'geser') transform += `translateX(${(1 - easeIn) * 220}px) `;
  if (kind === 'zoom') transform += `scale(${0.82 + 0.18 * easeIn}) `;
  if (kind === 'sapu') transform += `translateY(${(1 - easeIn) * 120}px) `;
  opacity *= first ? 1 : Math.min(1, inP * 1.6);
  if (nextKind === 'geser') transform += `translateX(${-easeOut * 220}px) `;
  if (nextKind === 'zoom') transform += `scale(${1 + 0.35 * easeOut}) `;
  if (nextKind === 'sapu') transform += `translateY(${-easeOut * 120}px) `;
  opacity *= 1 - easeOut * 0.7;
  // The panel: comes in over the last frames of this screen, leaves over the first of the next.
  const panelIn = !last && nextKind === 'sapu' ? easeOut : 0;
  const panelOut = !first && kind === 'sapu' ? 1 - easeIn : 0;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform, opacity }}>{children}</AbsoluteFill>
      {panelIn > 0 && <Panel from={-1 + panelIn} color={palette.accent} />}
      {panelOut > 0 && <Panel from={1 - panelOut} color={palette.accent} />}
    </AbsoluteFill>
  );
}

/** A slanted full-height panel; `from` -1 = off left, 0 = covering, 1 = off right. */
function Panel({ from, color }: { from: number; color: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: -200,
        bottom: -200,
        left: -300,
        width: 1680,
        background: color,
        transform: `translateX(${from * 1700}px) skewX(-12deg)`,
      }}
    />
  );
}
