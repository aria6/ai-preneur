import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SM_VIDEO, type SmVideoRecipe } from '@ai-preneur/shared';
import { ensureBrowser, renderMedia, renderStill, selectComposition } from '@remotion/renderer';

import { synthesize, type TtsProvider, type VoiceOptions } from './tts.js';
import type { ReelProps, ReelSegment } from './types.js';

export interface RenderJob {
  recipe: SmVideoRecipe;
  voice: VoiceOptions;
  /** Small label at the top of every screen (e.g. "@akun"). */
  label: string;
  tts: TtsProvider;
  /** Where the narration clips, the video and the thumbnail are written. */
  workDir: string;
  /** Chrome/Chromium to render with; null = Remotion's own headless shell. */
  browserExecutable: string | null;
  /** Frames rendered in parallel (1 keeps memory low on small servers). */
  concurrency: number;
}

export interface RenderResult {
  videoFile: string;
  thumbnailFile: string;
  durationSec: number;
}

const BUNDLE_DIR = fileURLToPath(new URL('./bundle', import.meta.url));
/** Breathing room after each narration before the next screen. */
const PAUSE_SEC = 0.35;
const MIN_SEGMENT_SEC = 1.5;

/** Serves the narration clips to the headless browser (localhost only). */
async function serveDir(dir: string): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => {
    const name = basename(decodeURIComponent((req.url ?? '/').split('?')[0] ?? ''));
    const type = name.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
    const stream = createReadStream(join(dir, name));
    stream.on('error', () => {
      res.statusCode = 404;
      res.end();
    });
    res.setHeader('Content-Type', type);
    res.setHeader('Access-Control-Allow-Origin', '*');
    stream.pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Server audio gagal dibuka.');
  return { server, url: `http://127.0.0.1:${address.port}` };
}

/** Narration → durations → Remotion render (H.264 MP4) + JPEG thumbnail. */
export async function renderReel(
  job: RenderJob,
  onProgress: (fraction: number) => void = () => {},
): Promise<RenderResult> {
  await mkdir(job.workDir, { recursive: true });
  const { recipe } = job;
  const parts: Omit<ReelSegment, 'audioSrc' | 'durationInFrames'>[] = [
    { kind: 'hook', number: 0, heading: recipe.hook.heading, text: recipe.hook.text },
    ...recipe.points.map((point, index) => ({
      kind: 'point' as const,
      number: index + 1,
      heading: point.heading,
      text: point.text,
    })),
    { kind: 'cta', number: 0, heading: recipe.cta.heading, text: recipe.cta.text },
  ];
  const narrations = [
    recipe.hook.narration,
    ...recipe.points.map((point) => point.narration),
    recipe.cta.narration,
  ];

  const clips: { name: string; seconds: number }[] = [];
  for (const [index, narration] of narrations.entries()) {
    const clip = await synthesize(
      job.tts,
      narration,
      job.voice,
      join(job.workDir, `narasi-${index + 1}.mp3`),
    );
    clips.push({ name: basename(clip.file), seconds: clip.seconds });
    onProgress(((index + 1) / narrations.length) * 0.15);
  }

  const { server, url } = await serveDir(job.workDir);
  try {
    const segments: ReelSegment[] = parts.map((part, index) => {
      const clip = clips[index]!;
      return {
        ...part,
        audioSrc: `${url}/${encodeURIComponent(clip.name)}`,
        durationInFrames: Math.ceil(
          Math.max(MIN_SEGMENT_SEC, clip.seconds + PAUSE_SEC) * SM_VIDEO.fps,
        ),
      };
    });
    const inputProps: ReelProps = { template: recipe.template, label: job.label, segments };

    const browserExecutable = job.browserExecutable;
    if (!browserExecutable) await ensureBrowser();
    const composition = await selectComposition({
      serveUrl: BUNDLE_DIR,
      id: 'Reel',
      inputProps,
      browserExecutable,
    });

    const videoFile = join(job.workDir, 'video.mp4');
    await renderMedia({
      composition,
      serveUrl: BUNDLE_DIR,
      codec: 'h264',
      x264Preset: 'veryfast',
      outputLocation: videoFile,
      inputProps,
      concurrency: job.concurrency,
      browserExecutable,
      onProgress: ({ progress }) => onProgress(0.15 + progress * 0.8),
    });

    const thumbnailFile = join(job.workDir, 'thumbnail.jpg');
    await renderStill({
      composition,
      serveUrl: BUNDLE_DIR,
      output: thumbnailFile,
      inputProps,
      frame: Math.min(composition.durationInFrames - 1, SM_VIDEO.fps),
      imageFormat: 'jpeg',
      browserExecutable,
    });
    await stat(videoFile);
    onProgress(1);
    return {
      videoFile,
      thumbnailFile,
      durationSec: composition.durationInFrames / composition.fps,
    };
  } finally {
    server.close();
  }
}
