import type { SmCameraMove } from '@ai-preneur/shared';
import { createContext, useContext, type ReactNode } from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

import type { ReelBeat } from '../types';
import { fitSize, usePalette } from './theme';

/**
 * What keeps an `animasi-2d` screen moving after its pictures have appeared: a virtual
 * camera that changes with every beat (one narration sentence), the scene item the
 * sentence talks about highlighted, key words stamped big, and transitions between
 * screens. Short-form viewers leave when the picture stands still for long, so something
 * changes every few seconds.
 */

// ---- Beats ------------------------------------------------------------------------------

/** The beat being spoken at this frame (index), or -1 before the first. */
export function useBeatIndex(beats: ReelBeat[]): number {
  const frame = useCurrentFrame();
  let current = -1;
  for (let i = 0; i < beats.length; i++) if (beats[i]!.from <= frame) current = i;
  return current;
}

// ---- Camera -----------------------------------------------------------------------------

interface CameraState {
  scale: number;
  x: number;
  y: number;
}

const ease = (t: number) => 1 - (1 - t) ** 2;

/** Where a move puts the camera `t` (0–1) of the way through its beat. */
function moveAt(move: SmCameraMove, t: number, sinceStart: number, fps: number): CameraState {
  const p = ease(Math.min(1, Math.max(0, t)));
  switch (move) {
    case 'dekat':
      return { scale: 1 + 0.08 * p, x: 0, y: -8 * p };
    case 'jauh':
      return { scale: 1.08 - 0.07 * p, x: 0, y: 0 };
    case 'kiri':
      return { scale: 1.07, x: 38 - 76 * p, y: 0 };
    case 'kanan':
      return { scale: 1.07, x: -38 + 76 * p, y: 0 };
    case 'hentak': {
      // A quick push that overshoots a little, then keeps creeping in.
      const kick = spring({
        frame: sinceStart,
        fps,
        config: { damping: 9, stiffness: 260, mass: 0.6 },
      });
      return { scale: 1 + 0.08 * kick + 0.02 * p, x: 0, y: -6 * kick };
    }
    default:
      return { scale: 1.02 + 0.01 * Math.sin(t * Math.PI), x: 0, y: 0 };
  }
}

function useCamera(beats: ReelBeat[], duration: number): CameraState {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const index = useBeatIndex(beats);
  if (index < 0) return { scale: 1, x: 0, y: 0 };
  const stateOf = (i: number, at: number): CameraState => {
    const beat = beats[i]!;
    const end = beats[i + 1]?.from ?? duration;
    return moveAt(
      beat.camera,
      (at - beat.from) / Math.max(1, end - beat.from),
      at - beat.from,
      fps,
    );
  };
  const current = stateOf(index, frame);
  if (index === 0) return current;
  // Glide from where the previous beat ended instead of jumping.
  const start = beats[index]!.from;
  const previous = stateOf(index - 1, start);
  const blend = spring({
    frame: frame - start,
    fps,
    config: { damping: 200 },
    durationInFrames: 14,
  });
  const mix = (a: number, b: number) => a + (b - a) * blend;
  return {
    scale: mix(previous.scale, current.scale),
    x: mix(previous.x, current.x),
    y: mix(previous.y, current.y),
  };
}

/** Moves everything inside like a camera (origin near the middle of the scene area). */
export function Camera({
  beats,
  duration,
  children,
}: {
  beats: ReelBeat[];
  duration: number;
  children: ReactNode;
}) {
  const camera = useCamera(beats, duration);
  return (
    <AbsoluteFill
      style={{
        transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
        transformOrigin: '540px 800px',
      }}
    >
      {children}
    </AbsoluteFill>
  );
}

// ---- Highlight --------------------------------------------------------------------------

/** The scene item (1-based) the current sentence talks about, and since when. */
export const FocusContext = createContext<{ item: number | null; since: number }>({
  item: null,
  since: 0,
});

/** Dims items that are not being talked about; lifts the one that is. */
export function useFocus(item: number): { opacity: number; scale: number } {
  const { item: focused, since } = useContext(FocusContext);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (focused === null) return { opacity: 1, scale: 1 };
  const p = spring({ frame: frame - since, fps, config: { damping: 200 }, durationInFrames: 10 });
  return focused === item
    ? { opacity: 1, scale: 1 + 0.07 * p }
    : { opacity: 1 - 0.62 * p, scale: 1 - 0.04 * p };
}

export function FocusProvider({ beats, children }: { beats: ReelBeat[]; children: ReactNode }) {
  const index = useBeatIndex(beats);
  const beat = index >= 0 ? beats[index] : undefined;
  const frame = useCurrentFrame();
  // Only once the item is on screen: dimming everything while waiting for it looks broken.
  const since = Math.max(beat?.from ?? 0, beat?.focusAt ?? 0);
  const value = { item: beat?.focus && frame >= since ? beat.focus : null, since };
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

// ---- Key word ---------------------------------------------------------------------------

/**
 * The current beat's key word, stamped in the title area (the title steps aside while it
 * shows). Returns how visible the stamp is (0–1) so the title can make room.
 */
export function useKeyword(beats: ReelBeat[], duration: number) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const index = useBeatIndex(beats);
  const beat = index >= 0 ? beats[index] : undefined;
  if (!beat?.keyword) return { word: null, enter: 0, visible: 0 };
  const end = beats[index + 1]?.from ?? duration;
  const enter = spring({
    frame: frame - beat.from,
    fps,
    config: { damping: 10, stiffness: 220, mass: 0.7 },
  });
  // The last beat's word stays until the screen leaves (the title doesn't come back).
  const leave = beats[index + 1]
    ? interpolate(frame, [end - 6, end], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 1;
  return { word: beat.keyword, enter, visible: Math.min(1, enter * 1.4) * leave };
}

export function KeywordStamp({
  word,
  enter,
  visible,
  tilt,
}: {
  word: string;
  enter: number;
  visible: number;
  tilt: number;
}) {
  const palette = usePalette();
  // Lands from big to its size, like a stamp.
  const scale = interpolate(enter, [0, 1], [1.8, 1]);
  return (
    <div
      style={{
        position: 'absolute',
        top: 220,
        left: 60,
        right: 60,
        height: 320,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: visible,
        transform: `scale(${scale}) rotate(${tilt}deg)`,
      }}
    >
      <div
        style={{
          padding: '18px 44px 22px',
          borderRadius: 28,
          background: palette.accent,
          color: palette.from,
          fontSize: fitSize(word, 104, 64),
          fontWeight: 900,
          lineHeight: 1.05,
          textAlign: 'center',
          boxShadow: '0 18px 0 rgba(0,0,0,0.22)',
        }}
      >
        {word}
      </div>
    </div>
  );
}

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

// ---- Background -------------------------------------------------------------------------

/** Soft shapes drifting behind everything (gradients only: cheap to render). */
export function Drift() {
  const palette = usePalette();
  const frame = useCurrentFrame();
  const shapes = [
    { x: 150, y: 420, r: 260, c: palette.accent, s: 0.7 },
    { x: 930, y: 760, r: 320, c: palette.accent2, s: 0.5 },
    { x: 220, y: 1300, r: 300, c: palette.accent2, s: 0.6 },
    { x: 880, y: 1650, r: 240, c: palette.accent, s: 0.8 },
  ];
  return (
    <AbsoluteFill>
      {shapes.map((shape, index) => {
        const x = shape.x + Math.sin(frame / (80 / shape.s) + index) * 60;
        const y = shape.y + Math.cos(frame / (95 / shape.s) + index * 2) * 50;
        return (
          <div
            key={index}
            style={{
              position: 'absolute',
              left: x - shape.r,
              top: y - shape.r,
              width: shape.r * 2,
              height: shape.r * 2,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${shape.c}26, transparent 70%)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
}
