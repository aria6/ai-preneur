import { writeFile } from 'node:fs/promises';

import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

/** Narration text-to-speech. "edge" = Microsoft Edge read-aloud voices (free, unofficial). */
export type TtsProvider = 'edge' | 'silent';

export interface EdgeVoice {
  shortName: string;
  locale: string;
  gender: string;
  multilingual: boolean;
}

export interface VoiceOptions {
  voice: string;
  /** Percent, -50..50. */
  rate: number;
  /** Hz, -20..20. */
  pitch: number;
}

/** 24 kHz mono MP3 at a constant 48 kbit/s: duration = bytes × 8 / 48 000. */
const MP3_BITRATE = 48_000;

const signed = (value: number, unit: string) => `${value >= 0 ? '+' : ''}${value}${unit}`;

export async function listEdgeVoices(): Promise<EdgeVoice[]> {
  const tts = new MsEdgeTTS();
  try {
    const voices = await tts.getVoices();
    return voices.map((voice) => ({
      shortName: voice.ShortName,
      locale: voice.Locale,
      gender: voice.Gender,
      multilingual: voice.ShortName.includes('Multilingual'),
    }));
  } finally {
    tts.close();
  }
}

/** A spoken word and when it is said (seconds from the start of the clip). */
export interface SpokenWord {
  text: string;
  start: number;
  end: number;
}

/** Edge TTS word-boundary metadata: offsets in 100-ns ticks. */
function parseBoundaries(chunks: string[]): SpokenWord[] {
  const words: SpokenWord[] = [];
  for (const chunk of chunks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(chunk);
    } catch {
      continue;
    }
    const items = (parsed as { Metadata?: unknown[] }).Metadata ?? [];
    for (const item of items) {
      const entry = item as {
        Type?: string;
        Data?: { Offset?: number; Duration?: number; text?: { Text?: string } };
      };
      const word = entry.Data?.text?.Text?.trim();
      if (entry.Type !== 'WordBoundary' || !word || entry.Data?.Offset === undefined) continue;
      const start = entry.Data.Offset / 10_000_000;
      words.push({ text: word, start, end: start + (entry.Data.Duration ?? 0) / 10_000_000 });
    }
  }
  return words.toSorted((a, b) => a.start - b.start);
}

async function edgeMp3(
  text: string,
  options: VoiceOptions,
  withWords = false,
): Promise<{ audio: Buffer; words: SpokenWord[] }> {
  const tts = new MsEdgeTTS({ synthesisTimeoutMs: 60_000 });
  try {
    await tts.setMetadata(
      options.voice,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
      withWords ? { wordBoundaryEnabled: true } : undefined,
    );
    const { audioStream, metadataStream } = tts.toStream(text, {
      rate: signed(options.rate, '%'),
      pitch: signed(options.pitch, 'Hz'),
    });
    const metadata: string[] = [];
    metadataStream?.on('data', (chunk: Buffer) => metadata.push(chunk.toString()));
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) chunks.push(Buffer.from(chunk as Uint8Array));
    const audio = Buffer.concat(chunks);
    if (audio.length === 0) throw new Error('Edge TTS tidak mengembalikan audio.');
    return { audio, words: parseBoundaries(metadata) };
  } finally {
    tts.close();
  }
}

/** Even split of the clip over the words (no timing data: silent TTS, or none came back). */
export function estimateWords(text: string, seconds: number): SpokenWord[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const weights = tokens.map((token) => Math.max(2, token.length));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let at = 0;
  return tokens.map((token, index) => {
    const length = (weights[index]! / total) * seconds;
    const word = { text: token, start: at, end: at + length * 0.9 };
    at += length;
    return word;
  });
}

/** Silent WAV with a duration estimated from the text (tests, or when TTS is off). */
function silentWav(text: string): { audio: Buffer; seconds: number } {
  const words = text.split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(1.5, words / 2.6);
  const rate = 8_000;
  const samples = Math.round(seconds * rate);
  const audio = Buffer.alloc(44 + samples * 2);
  audio.write('RIFF', 0);
  audio.writeUInt32LE(36 + samples * 2, 4);
  audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(rate, 24);
  audio.writeUInt32LE(rate * 2, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write('data', 36);
  audio.writeUInt32LE(samples * 2, 40);
  return { audio, seconds };
}

/**
 * Speaks `text` into `file` (.mp3 for edge, .wav for silent); returns its duration and
 * when each word is said.
 */
export async function synthesize(
  provider: TtsProvider,
  text: string,
  options: VoiceOptions,
  file: string,
): Promise<{ file: string; seconds: number; words: SpokenWord[] }> {
  if (provider === 'silent') {
    const { audio, seconds } = silentWav(text);
    const path = file.replace(/\.\w+$/, '.wav');
    await writeFile(path, audio);
    return { file: path, seconds, words: estimateWords(text, seconds) };
  }
  const { audio, words } = await edgeMp3(text, options, true);
  const path = file.replace(/\.\w+$/, '.mp3');
  await writeFile(path, audio);
  const seconds = (audio.length * 8) / MP3_BITRATE;
  return { file: path, seconds, words: words.length > 0 ? words : estimateWords(text, seconds) };
}

/** A short preview of a voice ("Coba dengar") as MP3. */
export async function previewVoice(text: string, options: VoiceOptions): Promise<Buffer> {
  return (await edgeMp3(text, options)).audio;
}
