import type {
  SmBackdrop,
  SmPaletteColors,
  SmSceneVisual,
  SmTemplate,
  SmVisualStyle,
} from '@ai-preneur/shared';

/** A narrated word, in frames from the start of its screen. */
export interface ReelWord {
  text: string;
  from: number;
  to: number;
  /** A sentence ends (or the voice pauses) after this word: captions start a new group. */
  breakAfter: boolean;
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
  /**
   * `animasi-2d`: the Sutradara Adegan's scene for this screen, compiled (CommonJS), or
   * null (the template scene).
   */
  sceneJs: string | null;
}

export interface ReelProps {
  template: SmTemplate;
  visualStyle: SmVisualStyle;
  palette: SmPaletteColors;
  segments: ReelSegment[];
  /** Small label at the top (e.g. the account handle). */
  label: string;
  /** Backsound + effects (one track for the whole video), or null. */
  soundSrc: string | null;
  /** SVG data URIs of the `emoji:*` pictures used. */
  pictures: Record<string, string>;
  /** Moving background motif. */
  backdrop?: SmBackdrop;
  /** Scene check: a failing directed scene throws instead of showing the template. */
  strict?: boolean;
  [key: string]: unknown;
}

/** The cover image (1080×1920, safe for Instagram's 4:5 grid crop). */
export interface CoverProps {
  title: string;
  /** Library key of the main picture, or null (title only). */
  picture: string | null;
  palette: SmPaletteColors;
  backdrop?: SmBackdrop;
  label: string;
  pictures: Record<string, string>;
  /**
   * The hook's directed scene (animasi-2d): the cover shows its stage at `frame` (frozen)
   * under the title, so the cover looks like the video. Null = picture cover.
   */
  scene?: { js: string; frame: number; info: CoverSceneInfo } | null;
  [key: string]: unknown;
}

export interface CoverSceneInfo {
  heading: string;
  text: string;
  words: ReelWord[];
  duration: number;
}
