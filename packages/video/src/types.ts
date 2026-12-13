import type { SmPaletteColors, SmSceneVisual, SmTemplate, SmVisualStyle } from '@ai-preneur/shared';

/** A narrated word, in frames from the start of its screen. */
export interface ReelWord {
  text: string;
  from: number;
  to: number;
}

/** One screen of the reel as the Remotion composition receives it. */
export interface ReelSegment {
  kind: 'hook' | 'point' | 'cta';
  /** 1-based number of a point (list numbering); 0 for hook/cta. */
  number: number;
  heading: string;
  text: string;
  /** URL of the narration audio (served to the renderer), or null for silence. */
  audioSrc: string | null;
  durationInFrames: number;
  /** Narration words (captions of `animasi-2d`). */
  words: ReelWord[];
  /** `animasi-2d`: what the screen shows (pictures already resolved). */
  visual: SmSceneVisual | null;
  /**
   * `animasi-2d`: frame (from the screen's start) at which each part appears — the main
   * picture first, then every item, timed to the word that names it.
   */
  cues: number[];
}

export interface ReelProps {
  template: SmTemplate;
  visualStyle: SmVisualStyle;
  palette: SmPaletteColors;
  /** Background motif of the theme (SVG data URI), or null. */
  motif: string | null;
  segments: ReelSegment[];
  /** Small label at the top (e.g. the account handle). */
  label: string;
  /** Backsound + effects (one track for the whole video), or null. */
  soundSrc: string | null;
  /** SVG data URIs of the `emoji:*` pictures used. */
  pictures: Record<string, string>;
  [key: string]: unknown;
}

/** The cover image (1080×1920, safe for Instagram's 4:5 grid crop). */
export interface CoverProps {
  title: string;
  /** Library key of the main picture, or null (title only). */
  picture: string | null;
  palette: SmPaletteColors;
  motif: string | null;
  label: string;
  pictures: Record<string, string>;
  [key: string]: unknown;
}
