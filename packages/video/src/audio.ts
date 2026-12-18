import { writeFile } from 'node:fs/promises';

import type { SmMusicMood } from '@ai-preneur/shared';

/**
 * Backsound + sound effects, synthesized for each video (no music files, no licenses):
 * one mono WAV the length of the video. The music stays well under the narration, fades in,
 * and ends with a slow fade (never a hit at the end). Effects land on the moments the
 * pictures appear.
 */

export interface SoundCue {
  /** Seconds from the start of the video. */
  at: number;
  kind: 'pop' | 'whoosh' | 'ding' | 'bubble';
}

export interface BedOptions {
  durationSec: number;
  /** null = effects only. */
  mood: SmMusicMood | null;
  /** [start, end] seconds where the voice speaks. */
  speech: [number, number][];
  cues: SoundCue[];
}

const RATE = 22_050;
const TAU = Math.PI * 2;

/** MIDI note → Hz. */
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Deterministic noise (same video → same sound). */
function noise(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 4_294_967_296) * 2 - 1;
  };
}

interface MoodSpec {
  bpm: number;
  /** Chords as MIDI notes; each lasts two bars. */
  chords: number[][];
  bass: number[];
  /** Arpeggio notes per beat (0 = none). */
  arpPerBeat: number;
  drums: boolean;
  padLevel: number;
  arpLevel: number;
}

const MOODS: Record<SmMusicMood, MoodSpec> = {
  santai: {
    bpm: 84,
    chords: [
      [60, 64, 67, 71],
      [55, 59, 62, 67],
      [57, 60, 64, 67],
      [53, 57, 60, 64],
    ],
    bass: [36, 31, 33, 29],
    arpPerBeat: 2,
    drums: false,
    padLevel: 0.22,
    arpLevel: 0.16,
  },
  semangat: {
    bpm: 112,
    chords: [
      [64, 67, 71, 74],
      [60, 64, 67, 72],
      [55, 59, 62, 67],
      [62, 66, 69, 74],
    ],
    bass: [40, 36, 43, 38],
    arpPerBeat: 2,
    drums: true,
    padLevel: 0.16,
    arpLevel: 0.18,
  },
  serius: {
    bpm: 72,
    chords: [
      [50, 57, 62, 65],
      [46, 53, 58, 62],
      [53, 57, 60, 65],
      [48, 55, 60, 64],
    ],
    bass: [38, 34, 41, 36],
    arpPerBeat: 1,
    drums: false,
    padLevel: 0.26,
    arpLevel: 0.12,
  },
};

function addTone(
  out: Float32Array,
  start: number,
  length: number,
  freq: number,
  level: number,
  shape: (t: number, length: number) => number,
  harmonics: [number, number][] = [[1, 1]],
) {
  const from = Math.max(0, Math.floor(start * RATE));
  const to = Math.min(out.length, Math.floor((start + length) * RATE));
  for (let i = from; i < to; i++) {
    const t = i / RATE - start;
    let value = 0;
    for (const [mult, amp] of harmonics) value += Math.sin(TAU * freq * mult * t) * amp;
    out[i]! += value * level * shape(t, length);
  }
}

const pluckEnv = (t: number) => Math.min(1, t / 0.01) * Math.exp(-t * 5);
const padEnv = (t: number, length: number) =>
  Math.min(1, t / 0.8) * Math.min(1, Math.max(0, (length - t) / 0.8));

/** Arpeggio orders (indexes into the chord's notes), one per pass. */
const ARP_PATTERNS = [
  [0, 1, 2, 3],
  [0, 2, 1, 3, 2, 1],
  [3, 2, 1, 0],
  [0, 2, 3, 1],
];

function music(mood: SmMusicMood, seconds: number): Float32Array {
  const spec = MOODS[mood];
  const out = new Float32Array(Math.ceil(seconds * RATE));
  const beat = 60 / spec.bpm;
  const chordLength = beat * 8;
  const rand = noise(7);

  for (let index = 0, start = 0; start < seconds; index++, start += chordLength) {
    const chord = spec.chords[index % spec.chords.length]!;
    // Each pass through the progression is arranged a little differently so the loop doesn't
    // sound like one clip repeating: another arpeggio pattern, a higher octave now and then,
    // and every fourth pass a thinner part (no arpeggio, no hats).
    const pass = Math.floor(index / spec.chords.length);
    const thin = pass % 4 === 3;
    const pattern = ARP_PATTERNS[pass % ARP_PATTERNS.length]!;
    const octave = pass % 3 === 2 ? 24 : 12;
    const bass = spec.bass[index % spec.bass.length]!;
    // Pad: soft detuned sines, overlapping the next chord a little.
    for (const note of chord)
      for (const detune of [-0.08, 0.08])
        addTone(out, start, chordLength + 0.6, hz(note + detune), spec.padLevel / 6, padEnv, [
          [1, 1],
          [2, 0.18],
        ]);
    // Bass on the bar starts.
    for (const bar of [0, 4])
      addTone(
        out,
        start + bar * beat,
        beat * 3.5,
        hz(bass),
        0.2,
        (t) => Math.min(1, t / 0.02) * Math.exp(-t * 0.9),
      );
    // Arpeggio.
    if (spec.arpPerBeat > 0 && !thin) {
      const step = beat / spec.arpPerBeat;
      const steps = 8 * spec.arpPerBeat;
      for (let i = 0; i < steps; i++) {
        const note = chord[pattern[i % pattern.length]! % chord.length]! + octave;
        const level = spec.arpLevel * (octave > 12 ? 0.7 : 1);
        addTone(out, start + i * step, 0.9, hz(note), level, pluckEnv, [
          [1, 1],
          [2, 0.25],
          [3, 0.08],
        ]);
      }
    }
    // Soft drums (semangat): kick on the beats, a quiet hat in between.
    if (spec.drums)
      for (let i = 0; i < 8; i++) {
        const kick = start + i * beat;
        const from = Math.floor(kick * RATE);
        for (let s = 0; s < RATE * 0.22 && from + s < out.length; s++) {
          const t = s / RATE;
          out[from + s]! +=
            Math.sin(TAU * (50 + 90 * Math.exp(-t * 30)) * t) * 0.32 * Math.exp(-t * 14);
        }
        if (thin) continue;
        const hat = Math.floor((kick + beat / 2) * RATE);
        for (let s = 0; s < RATE * 0.05 && hat + s < out.length; s++)
          out[hat + s]! += rand() * 0.035 * Math.exp((-s / RATE) * 70);
      }
  }
  return out;
}

function addEffect(out: Float32Array, cue: SoundCue, rand: () => number) {
  const from = Math.floor(cue.at * RATE);
  const put = (s: number, value: number) => {
    if (from + s >= 0 && from + s < out.length) out[from + s]! += value;
  };
  if (cue.kind === 'pop') {
    for (let s = 0; s < RATE * 0.09; s++) {
      const t = s / RATE;
      put(s, Math.sin(TAU * (380 + 5_000 * t) * t) * 0.3 * Math.exp(-t * 40));
    }
  } else if (cue.kind === 'whoosh') {
    // Noise swell through a sweeping one-pole low-pass.
    let low = 0;
    const length = RATE * 0.32;
    for (let s = 0; s < length; s++) {
      const p = s / length;
      const cutoff = 0.02 + 0.25 * Math.sin(Math.PI * p);
      low += cutoff * (rand() - low);
      put(s - Math.floor(length * 0.6), low * 0.55 * Math.sin(Math.PI * p));
    }
  } else if (cue.kind === 'bubble') {
    // A few quick rising blips, like bubbles reaching the surface.
    for (let b = 0; b < 4; b++) {
      const start = Math.floor(RATE * (b * 0.07 + rand() * 0.03));
      const base = 500 + rand() * 400;
      for (let s = 0; s < RATE * 0.06; s++) {
        const t = s / RATE;
        put(start + s, Math.sin(TAU * (base + 9_000 * t) * t) * 0.16 * Math.exp(-t * 60));
      }
    }
  } else {
    for (let s = 0; s < RATE * 0.6; s++) {
      const t = s / RATE;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 7);
      put(s, (Math.sin(TAU * 1_320 * t) + 0.5 * Math.sin(TAU * 1_980 * t)) * 0.12 * env);
    }
  }
}

/** Pauses in the narration shorter than this keep the music down (no swell between sentences). */
const SHORT_PAUSE = 0.8;

/** Speech spans with the short pauses between them merged. */
function speakingSpans(speech: [number, number][]): [number, number][] {
  const spans: [number, number][] = [];
  for (const [from, to] of speech.toSorted((a, b) => a[0] - b[0])) {
    const last = spans.at(-1);
    if (last && from - last[1] < SHORT_PAUSE) last[1] = Math.max(last[1], to);
    else spans.push([from, to]);
  }
  return spans;
}

/**
 * Music level: well under the voice while it speaks (~20 dB below narration), a bit up only
 * in real pauses; dips quickly, comes back slowly (~1 s). Fade in at the start, slow fade at
 * the end.
 */
function musicGain(seconds: number, speech: [number, number][], durationSec: number): Float32Array {
  const gain = new Float32Array(Math.ceil(seconds * RATE));
  const loud = 0.3;
  const ducked = 0.1;
  const down = 1 / (0.06 * RATE);
  const up = 1 / (1 * RATE);
  const spans = speakingSpans(speech);
  let current = spans[0] && spans[0][0] < 0.5 ? ducked : loud;
  let spanIndex = 0;
  const fadeOut = Math.min(3, durationSec / 4);
  for (let i = 0; i < gain.length; i++) {
    const t = i / RATE;
    while (spanIndex < spans.length && spans[spanIndex]![1] + 0.2 < t) spanIndex++;
    const span = spans[spanIndex];
    // Dip a little before the voice starts, recover after it stops.
    const speaking = !!span && t >= span[0] - 0.2 && t <= span[1] + 0.2;
    const target = speaking ? ducked : loud;
    current += (target - current) * (target < current ? down : up);
    const fadeIn = Math.min(1, t / 1.2);
    const tail = Math.min(1, Math.max(0, (durationSec - t) / fadeOut));
    gain[i] = current * fadeIn * tail * tail;
  }
  return gain;
}

/** Writes the backsound + effects WAV for a video. */
export async function writeSoundBed(file: string, options: BedOptions): Promise<void> {
  const length = Math.ceil(options.durationSec * RATE);
  const mix = new Float32Array(length);
  if (options.mood) {
    const track = music(options.mood, options.durationSec);
    const gain = musicGain(options.durationSec, options.speech, options.durationSec);
    for (let i = 0; i < length; i++) mix[i] = (track[i] ?? 0) * (gain[i] ?? 0);
  }
  const rand = noise(42);
  // No effects in the last second: the ending stays soft.
  for (const cue of options.cues) if (cue.at < options.durationSec - 1) addEffect(mix, cue, rand);

  const data = Buffer.alloc(44 + length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + length * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) {
    const value = Math.tanh(mix[i]! * 1.1) * 0.9;
    data.writeInt16LE(Math.round(value * 32_767), 44 + i * 2);
  }
  await writeFile(file, data);
}
