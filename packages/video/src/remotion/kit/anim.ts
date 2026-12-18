import { createContext, useContext } from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Spring 0→1 starting at frame `at`. Never exactly 0: scale(0) can crash Chrome on Linux. */
export const pop = (frame: number, at: number, fps: number, damping = 12) =>
  Math.max(
    0.001,
    spring({ frame: frame - at, fps, config: { damping, stiffness: 140, mass: 0.7 } }),
  );

/** Eased 0→1 between frames `a` and `b`. */
export const prog = (frame: number, a: number, b: number) =>
  interpolate(frame, [a, b], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });

/** A spoken word of the screen (frames from the screen's start). */
export interface SceneWord {
  text: string;
  from: number;
  to: number;
}

/** What a directed scene knows about its screen. */
export interface SceneInfo {
  kind: 'hook' | 'point' | 'cta';
  /** 1-based point number (0 for hook/CTA). */
  number: number;
  heading: string;
  text: string;
  words: SceneWord[];
  /** Length of the screen in frames. */
  duration: number;
}

export const SceneContext = createContext<SceneInfo>({
  kind: 'point',
  number: 1,
  heading: '',
  text: '',
  words: [],
  duration: 300,
});

export function useScene(): SceneInfo {
  return useContext(SceneContext);
}

const norm = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '');

/**
 * `const at = useWords();` then `at('mikroba', 40)` = the frame the narration starts the
 * word (prefix match, accents ignored): `occurrence` 1 = the second time it is said. When
 * the word is not spoken, `fallback` is used.
 */
export function useWords(): (word: string, fallback: number, occurrence?: number) => number {
  const { words } = useScene();
  return (word, fallback, occurrence = 0) => {
    const target = norm(word);
    if (!target) return fallback;
    let seen = 0;
    for (const spoken of words) {
      if (norm(spoken.text).startsWith(target)) {
        if (seen === occurrence) return spoken.from;
        seen++;
      }
    }
    return fallback;
  };
}

/** frame, fps and the screen length in one call. */
export function useTime(): { frame: number; fps: number; duration: number } {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return { frame, fps, duration: useScene().duration };
}
