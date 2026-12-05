import type { SmTemplate } from '@ai-preneur/shared';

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
}

export interface ReelProps {
  template: SmTemplate;
  segments: ReelSegment[];
  /** Small label at the top (e.g. the account handle). */
  label: string;
  [key: string]: unknown;
}
