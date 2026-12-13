import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SM_PALETTE_COLORS,
  SM_PALETTES,
  SM_VIDEO,
  type SmCameraMove,
  type SmPalette,
  type SmPaletteColors,
  type SmSceneVisual,
  type SmVideoRecipe,
  type SmVideoSegment,
} from '@ai-preneur/shared';
import { ensureBrowser, renderMedia, renderStill, selectComposition } from '@remotion/renderer';

import { PictureLibrary, resolveVisual, type LibraryPicture } from './assets/catalog.js';
import { writeSoundBed, type SoundCue } from './audio.js';
import { synthesize, type SpokenWord, type TtsProvider, type VoiceOptions } from './tts.js';
import type { CoverProps, ReelBeat, ReelProps, ReelSegment, ReelWord } from './types.js';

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
  /** Campaign look; missing in jobs queued before these settings existed. */
  palette?: SmPalette;
  /** AI theme colors (win over `palette`). */
  theme?: { colors: SmPaletteColors };
  /** Backsound + sound effects (default on). */
  music?: boolean;
  /** `cover`: only the cover image again (the video is kept). Default: video + cover. */
  mode?: 'full' | 'cover';
  /** Pictures drawn by the AI Illustrator (besides the built-in ones). */
  library?: LibraryPicture[];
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
/** How long the number of an `angka` scene counts up (keep in sync with Reel). */
const COUNT_SEC = 1.2;

const simplify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '');

const bare = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Caption words: the spoken words (Edge gives no punctuation) matched back to the
 * narration text, so captions show its punctuation and never join two sentences. A
 * break also comes after a clear pause in the voice.
 */
export function captionWords(spoken: SpokenWord[], narration: string): ReelWord[] {
  const tokens = narration.split(/\s+/).filter((token) => bare(token));
  let next = 0;
  return spoken.map((word, index) => {
    const key = bare(word.text);
    let shown = word.text;
    let punctuated = false;
    let stop = false;
    // Look a few tokens ahead (numbers may be spoken as several words).
    for (let ahead = next; ahead < Math.min(tokens.length, next + 4); ahead++) {
      const token = tokens[ahead]!;
      if (key && (bare(token) === key || bare(token).startsWith(key))) {
        if (bare(token) === key) shown = token;
        punctuated = /[.!?;:]["')]?$/.test(token) && bare(token).endsWith(key);
        stop = /[.!?]["')]?$/.test(token) && bare(token).endsWith(key);
        next = ahead + 1;
        break;
      }
    }
    const following = spoken[index + 1];
    const pause = following ? following.start - word.end > 0.3 : false;
    const from = Math.round(word.start * SM_VIDEO.fps);
    return {
      text: shown,
      from,
      to: Math.max(from + 1, Math.round(word.end * SM_VIDEO.fps)),
      breakAfter: punctuated || pause,
      stop,
    };
  });
}

/**
 * When each part of a scene appears: the main picture right away, then every item at the
 * word that names it (or spread over the screen when the narration never says it).
 */
function cueFrames(visual: SmSceneVisual, words: ReelWord[], duration: number): number[] {
  const first = Math.round(0.15 * SM_VIDEO.fps);
  const frames = [first];
  const count = visual.items.length;
  let lastWord = -1;
  visual.items.forEach((item, index) => {
    const keys = item.label
      .split(/\s+/)
      .map(simplify)
      .filter((key) => key.length >= 3)
      .map((key) => key.slice(0, 5));
    const found = words.findIndex(
      (word, wordIndex) =>
        wordIndex > lastWord && keys.some((key) => simplify(word.text).startsWith(key)),
    );
    const spread = first + 12 + (index * (duration * 0.7 - first - 12)) / Math.max(1, count);
    let frame = found >= 0 ? words[found]!.from : spread;
    if (found >= 0) lastWord = found;
    frame = Math.min(duration - 10, Math.max(frame, frames.at(-1)! + 8));
    frames.push(Math.round(frame));
  });
  return frames;
}

/** Beats shorter than this join the one before; longer ones are split at a pause. */
const MIN_BEAT_SEC = 1.1;
const MAX_BEAT_SEC = 4;
const CAMERA_CYCLE: SmCameraMove[] = ['dekat', 'kanan', 'jauh', 'kiri'];

/**
 * The screen's beats: one per narration sentence (the Creator's direction in order, filled
 * in where missing), short sentences joined and long ones split, so the camera changes
 * every 1–4 seconds and never repeats the same move twice in a row.
 */
export function beatPlan(
  segment: SmVideoSegment,
  words: ReelWord[],
  kind: ReelSegment['kind'],
  items: number,
  seed: number,
  cues: number[] = [],
): ReelBeat[] {
  const fps = SM_VIDEO.fps;
  if (words.length === 0)
    return [
      {
        from: 0,
        camera: kind === 'hook' ? 'hentak' : 'dekat',
        keyword: null,
        focus: null,
        focusAt: 0,
      },
    ];
  // Sentences as word ranges.
  const sentences: { start: number; end: number; plan: number }[] = [];
  let start = 0;
  words.forEach((word, index) => {
    if (word.stop || index === words.length - 1) {
      sentences.push({ start, end: index, plan: sentences.length });
      start = index + 1;
    }
  });
  const seconds = (range: { start: number; end: number }) =>
    (words[range.end]!.to - words[range.start]!.from) / fps;
  // Join short sentences to the previous one (the first joins the next).
  const joined: typeof sentences = [];
  for (const sentence of sentences) {
    const last = joined.at(-1);
    if (last && seconds(sentence) < MIN_BEAT_SEC) last.end = sentence.end;
    else if (last && seconds(last) < MIN_BEAT_SEC && joined.length === 1) last.end = sentence.end;
    else joined.push({ ...sentence });
  }
  // Split long ones at the clearest pause near the middle (the second half is unplanned).
  const ranges: { start: number; end: number; plan: number | null }[] = [];
  const split = (range: { start: number; end: number; plan: number | null }) => {
    if (seconds(range) <= MAX_BEAT_SEC || range.end - range.start < 3) {
      ranges.push(range);
      return;
    }
    let best = -1;
    let bestScore = -Infinity;
    for (let i = range.start + 1; i < range.end - 1; i++) {
      const gap = words[i + 1]!.from - words[i]!.to;
      const middle = 1 - Math.abs((i - range.start) / (range.end - range.start) - 0.5) * 2;
      const score = gap / fps + (words[i]!.breakAfter ? 0.3 : 0) + middle * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    split({ start: range.start, end: best, plan: range.plan });
    split({ start: best + 1, end: range.end, plan: null });
  };
  joined.forEach((range) => split(range));

  const direction = segment.beats ?? [];
  const beats: ReelBeat[] = [];
  ranges.forEach((range, index) => {
    const planned = range.plan === null ? undefined : direction[range.plan];
    const previous = beats.at(-1)?.camera;
    let camera: SmCameraMove =
      planned?.camera ??
      (index === 0 && kind === 'hook'
        ? 'hentak'
        : CAMERA_CYCLE[(seed + index) % CAMERA_CYCLE.length]!);
    if (camera === previous) {
      const at = CAMERA_CYCLE.indexOf(camera);
      camera = CAMERA_CYCLE[(at + 1) % CAMERA_CYCLE.length]!;
    }
    const focus = planned?.focus && planned.focus <= items ? planned.focus : null;
    beats.push({
      // A few frames early: the picture moves as the sentence starts.
      from: index === 0 ? 0 : Math.max(0, words[range.start]!.from - 3),
      camera,
      keyword: planned?.keyword?.trim() || null,
      focus,
      focusAt: focus ? (cues[focus] ?? 0) : 0,
    });
  });
  return beats;
}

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

function lookOf(job: RenderJob): { palette: SmPaletteColors } {
  if (job.theme) return { palette: job.theme.colors };
  const key = job.palette && SM_PALETTES.includes(job.palette) ? job.palette : 'ungu';
  return { palette: SM_PALETTE_COLORS[key] };
}

/** Cover: the Creator's cover title (or the hook) and the hook's main picture. */
function coverProps(job: RenderJob, recipe: SmVideoRecipe, library: PictureLibrary): CoverProps {
  const title = recipe.coverTitle?.trim() || recipe.hook.text;
  const picture = resolveVisual(recipe.hook, library).icon ?? null;
  return {
    title,
    picture,
    ...lookOf(job),
    label: job.label,
    pictures: picture ? library.dataUris([picture]) : {},
  };
}

async function renderCover(job: RenderJob, props: CoverProps): Promise<string> {
  const browserExecutable = job.browserExecutable;
  if (!browserExecutable) await ensureBrowser();
  const composition = await selectComposition({
    serveUrl: BUNDLE_DIR,
    id: 'Cover',
    inputProps: props,
    browserExecutable,
  });
  const thumbnailFile = join(job.workDir, 'thumbnail.jpg');
  await renderStill({
    composition,
    serveUrl: BUNDLE_DIR,
    output: thumbnailFile,
    inputProps: props,
    frame: 0,
    imageFormat: 'jpeg',
    jpegQuality: 90,
    browserExecutable,
  });
  return thumbnailFile;
}

/**
 * Narration → durations → Remotion render (H.264 MP4) + JPEG cover. In `cover` mode only
 * the cover is made (no narration, no video).
 */
export async function renderReel(
  job: RenderJob,
  onProgress: (fraction: number) => void = () => {},
): Promise<RenderResult> {
  await mkdir(job.workDir, { recursive: true });
  const library = new PictureLibrary(job.library ?? []);
  if (job.mode === 'cover') {
    const thumbnailFile = await renderCover(job, coverProps(job, job.recipe, library));
    onProgress(1);
    return { videoFile: '', thumbnailFile, durationSec: 0 };
  }
  const recipe: SmVideoRecipe = {
    ...job.recipe,
    visualStyle: job.recipe.visualStyle ?? 'teks',
    musicMood: job.recipe.musicMood ?? null,
  };
  const animated = recipe.visualStyle === 'animasi-2d';
  const sources: { kind: ReelSegment['kind']; number: number; segment: SmVideoSegment }[] = [
    { kind: 'hook', number: 0, segment: recipe.hook },
    ...recipe.points.map((segment, index) => ({
      kind: 'point' as const,
      number: index + 1,
      segment,
    })),
    { kind: 'cta', number: 0, segment: recipe.cta },
  ];

  const clips: { name: string; seconds: number; words: SpokenWord[] }[] = [];
  for (const [index, { segment }] of sources.entries()) {
    const clip = await synthesize(
      job.tts,
      segment.narration,
      job.voice,
      join(job.workDir, `narasi-${index + 1}.mp3`),
    );
    clips.push({ name: basename(clip.file), seconds: clip.seconds, words: clip.words });
    onProgress(((index + 1) / sources.length) * 0.15);
  }

  let startFrame = 0;
  const speech: [number, number][] = [];
  const soundCues: SoundCue[] = [];
  const timeline = sources.map(({ kind, number, segment }, index) => {
    const clip = clips[index]!;
    const durationInFrames = Math.ceil(
      Math.max(MIN_SEGMENT_SEC, clip.seconds + PAUSE_SEC) * SM_VIDEO.fps,
    );
    const words = captionWords(clip.words, segment.narration);
    const visual = animated ? resolveVisual(segment, library, kind === 'cta') : null;
    const cues = visual ? cueFrames(visual, words, durationInFrames) : [];
    const beats = visual ? beatPlan(segment, words, kind, visual.items.length, index) : [];
    const startSec = startFrame / SM_VIDEO.fps;
    speech.push([startSec, startSec + clip.seconds]);
    if (index > 0) soundCues.push({ at: startSec, kind: 'whoosh' });
    cues.forEach((frame, cueIndex) => {
      const at = startSec + frame / SM_VIDEO.fps;
      soundCues.push({ at, kind: 'pop' });
      if (cueIndex === 0 && visual?.scene === 'angka')
        soundCues.push({ at: at + COUNT_SEC, kind: 'ding' });
    });
    beats.forEach((beat) => {
      if (beat.keyword) soundCues.push({ at: startSec + beat.from / SM_VIDEO.fps, kind: 'stamp' });
    });
    startFrame += durationInFrames;
    return { kind, number, segment, clip, durationInFrames, words, visual, cues, beats };
  });
  const totalSec = startFrame / SM_VIDEO.fps;

  let soundFile: string | null = null;
  if (job.music ?? true) {
    soundFile = 'suara-latar.wav';
    await writeSoundBed(join(job.workDir, soundFile), {
      durationSec: totalSec,
      mood: recipe.musicMood,
      speech,
      cues: soundCues,
    });
  }

  const { server, url } = await serveDir(job.workDir);
  try {
    const segments: ReelSegment[] = timeline.map((entry) => ({
      kind: entry.kind,
      number: entry.number,
      total: recipe.points.length,
      heading: entry.segment.heading,
      text: entry.segment.text,
      audioSrc: `${url}/${encodeURIComponent(entry.clip.name)}`,
      durationInFrames: entry.durationInFrames,
      words: entry.words,
      visual: entry.visual,
      cues: entry.cues,
      beats: entry.beats,
    }));
    const pictureKeys = timeline.flatMap((entry) =>
      entry.visual
        ? [entry.visual.icon ?? '', ...entry.visual.items.map((item) => item.icon ?? '')]
        : [],
    );
    const inputProps: ReelProps = {
      template: recipe.template,
      visualStyle: recipe.visualStyle,
      ...lookOf(job),
      label: job.label,
      segments,
      soundSrc: soundFile ? `${url}/${soundFile}` : null,
      pictures: library.dataUris(pictureKeys),
    };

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

    const thumbnailFile = await renderCover(job, coverProps(job, recipe, library));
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
