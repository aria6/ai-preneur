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

async function edgeMp3(text: string, options: VoiceOptions): Promise<Buffer> {
  const tts = new MsEdgeTTS({ synthesisTimeoutMs: 60_000 });
  try {
    await tts.setMetadata(options.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, {
      rate: signed(options.rate, '%'),
      pitch: signed(options.pitch, 'Hz'),
    });
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) chunks.push(Buffer.from(chunk as Uint8Array));
    const audio = Buffer.concat(chunks);
    if (audio.length === 0) throw new Error('Edge TTS tidak mengembalikan audio.');
    return audio;
  } finally {
    tts.close();
  }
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

/** Speaks `text` into `file` (.mp3 for edge, .wav for silent); returns its duration. */
export async function synthesize(
  provider: TtsProvider,
  text: string,
  options: VoiceOptions,
  file: string,
): Promise<{ file: string; seconds: number }> {
  if (provider === 'silent') {
    const { audio, seconds } = silentWav(text);
    const path = file.replace(/\.\w+$/, '.wav');
    await writeFile(path, audio);
    return { file: path, seconds };
  }
  const audio = await edgeMp3(text, options);
  const path = file.replace(/\.\w+$/, '.mp3');
  await writeFile(path, audio);
  return { file: path, seconds: (audio.length * 8) / MP3_BITRATE };
}

/** A short preview of a voice ("Coba dengar") as MP3. */
export async function previewVoice(text: string, options: VoiceOptions): Promise<Buffer> {
  return edgeMp3(text, options);
}
