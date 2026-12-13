import type {
  SmCameraMove,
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
  /** A sentence ends after this word (. ! ?): the next word starts a new beat. */
  stop: boolean;
}

/** One beat of an `animasi-2d` screen (about one narration sentence). */
export interface ReelBeat {
  /** Frame (from the screen's start) where the beat begins. */
  from: number;
  camera: SmCameraMove;
  /** Stamped big in the title area while the beat lasts. */
  keyword: string | null;
  /** 1-based scene item to highlight. */
  focus: number | null;
  /** Frame the highlighted item appears (the highlight waits for it). */
  focusAt: number;
}

/** One screen of the reel as the Remotion composition receives it. */
export interface ReelSegment {
  kind: 'hook' | 'point' | 'cta';
  /** 1-based number of a point (list numbering); 0 for hook/cta. */
  number: number;
  /** How many points the video has. */
  total: number;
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
  /** `animasi-2d`: what changes during each sentence (camera, key word, highlight). */
  beats: ReelBeat[];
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
  [key: string]: unknown;
}

/** The cover image (1080×1920, safe for Instagram's 4:5 grid crop). */
export interface CoverProps {
  title: string;
  /** Library key of the main picture, or null (title only). */
  picture: string | null;
  palette: SmPaletteColors;
  label: string;
  pictures: Record<string, string>;
  [key: string]: unknown;
}
