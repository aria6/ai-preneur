import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SM_PALETTE_COLORS,
  SM_PALETTES,
  SM_VIDEO,
  type SmBackdrop,
  type SmPalette,
  type SmPaletteColors,
  type SmSceneVisual,
  type SmVideoRecipe,
  type SmVideoSegment,
} from '@ai-preneur/shared';
import { ensureBrowser, renderMedia, renderStill, selectComposition } from '@remotion/renderer';

import { PictureLibrary, resolveVisual, type LibraryPicture } from './assets/catalog.js';
import { writeSoundBed, type SoundCue } from './audio.js';
import { compileScene, staticCheck, typecheckScenes } from './directed.js';
import { synthesize, type SpokenWord, type TtsProvider, type VoiceOptions } from './tts.js';
import type { CoverProps, ReelProps, ReelSegment, ReelWord } from './types.js';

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
  /** Background motif (default: the theme's suggestion). */
  backdrop?: SmBackdrop;
  /** Backsound + sound effects (default on). */
  music?: boolean;
  /**
   * `cover`: only the cover image again (the video is kept). `check`: test the directed
   * scenes (`scene.code` of every screen, whatever its status) without making a video.
   * Default: video + cover.
   */
  mode?: 'full' | 'cover' | 'check';
  /** Pictures drawn by the AI Illustrator (besides the built-in ones). */
  library?: LibraryPicture[];
}

export interface RenderResult {
  videoFile: string;
  thumbnailFile: string;
  durationSec: number;
  /** `check` mode: problems per screen (video order; empty = passed). */
  checks?: { screen: number; errors: string[] }[];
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
    // Look a few tokens ahead (numbers may be spoken as several words).
    for (let ahead = next; ahead < Math.min(tokens.length, next + 4); ahead++) {
      const token = tokens[ahead]!;
      if (key && (bare(token) === key || bare(token).startsWith(key))) {
        if (bare(token) === key) shown = token;
        punctuated = /[.!?;:]["')]?$/.test(token) && bare(token).endsWith(key);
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

/** Frame (from the screen's start) where a word is said (prefix match), or null. */
function wordFrame(words: ReelWord[], word: string, occurrence: number): number | null {
  const target = simplify(word);
  if (!target) return null;
  let seen = 0;
  for (const spoken of words)
    if (simplify(spoken.text).startsWith(target)) {
      if (seen === occurrence) return spoken.from;
      seen++;
    }
  return null;
}

/** First line of a render error, without the stack and Remotion's wrapping. */
function errorLine(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const line = raw
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part && !part.startsWith('at '));
  return (line ?? raw).replace(/^Error:\s*/, '').slice(0, 400);
}

/**
 * The check's render test: each directed scene (passed the static and type checks) drawn
 * alone at three moments, errors thrown instead of hidden behind the template.
 */
async function checkStills(
  job: RenderJob,
  props: ReelProps,
  timeline: { segment: SmVideoSegment; durationInFrames: number; sceneJs: string | null }[],
  errors: Map<number, string[]>,
): Promise<{ screen: number; errors: string[] }[]> {
  const browserExecutable = job.browserExecutable;
  if (!browserExecutable) await ensureBrowser();
  const results: { screen: number; errors: string[] }[] = [];
  for (const [index, entry] of timeline.entries()) {
    if (!errors.has(index)) continue;
    const found = errors.get(index)!;
    const segment = props.segments[index]!;
    if (found.length === 0 && segment.sceneJs) {
      const single: ReelProps = {
        ...props,
        segments: [{ ...segment, audioSrc: null }],
        soundSrc: null,
        strict: true,
      };
      try {
        const composition = await selectComposition({
          serveUrl: BUNDLE_DIR,
          id: 'Reel',
          inputProps: single,
          browserExecutable,
        });
        const last = entry.durationInFrames - 1;
        for (const frame of [3, Math.round(last * 0.5), Math.max(0, last - 10)]) {
          await renderStill({
            composition,
            serveUrl: BUNDLE_DIR,
            output: join(job.workDir, `uji-${index}-${frame}.jpeg`),
            imageFormat: 'jpeg',
            frame,
            inputProps: single,
            browserExecutable,
          });
        }
      } catch (error) {
        found.push(`Saat dirender: ${errorLine(error)}`);
      }
    }
    results.push({ screen: index, errors: found });
  }
  return results;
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

function lookOf(job: RenderJob): { palette: SmPaletteColors; backdrop: SmBackdrop } {
  const key = job.palette && SM_PALETTES.includes(job.palette) ? job.palette : 'ungu';
  const palette = job.theme ? job.theme.colors : SM_PALETTE_COLORS[key];
  const backdrop = job.backdrop ?? palette.backdrop ?? 'polos';
  return { palette, backdrop };
}

/** The hook's directed scene as the cover shows it: timing from the render, or estimated. */
interface CoverScene {
  js: string;
  words: ReelWord[];
  duration: number;
}

/** Hook scene for a cover-only render (no narration): word timing estimated from the text. */
function estimatedCoverScene(recipe: SmVideoRecipe): CoverScene | null {
  const scene = recipe.hook.scene;
  if (recipe.visualStyle !== 'animasi-2d' || scene?.status !== 'ok') return null;
  const perWord = Math.round(0.38 * SM_VIDEO.fps);
  const words = recipe.hook.narration
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((text, index) => ({
      text,
      from: index * perWord,
      to: index * perWord + perWord - 1,
      breakAfter: false,
    }));
  const seconds = (words.length * perWord) / SM_VIDEO.fps + PAUSE_SEC + scene.hold;
  return {
    js: compileScene(scene.code),
    words,
    duration: Math.ceil(Math.max(MIN_SEGMENT_SEC, seconds) * SM_VIDEO.fps),
  };
}

/**
 * Cover: the Creator's cover title (or the hook) over the hook's directed scene (frozen near
 * its end, so everything has appeared) — or, without one, over the hook's main picture.
 */
function coverProps(
  job: RenderJob,
  recipe: SmVideoRecipe,
  library: PictureLibrary,
  hookScene: CoverScene | null,
): CoverProps {
  const title = recipe.coverTitle?.trim() || recipe.hook.text;
  const picture = resolveVisual(recipe.hook, library).icon ?? null;
  return {
    title,
    picture,
    ...lookOf(job),
    label: job.label,
    pictures: picture ? library.dataUris([picture]) : {},
    scene: hookScene
      ? {
          js: hookScene.js,
          frame: Math.max(0, hookScene.duration - 12),
          info: {
            heading: recipe.hook.heading,
            text: recipe.hook.text,
            words: hookScene.words,
            duration: hookScene.duration,
          },
        }
      : null,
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
    frame: props.scene?.frame ?? 0,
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
    const thumbnailFile = await renderCover(
      job,
      coverProps(job, job.recipe, library, estimatedCoverScene(job.recipe)),
    );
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

  // Directed scenes: checked (check mode) or taken as they are (status ok).
  const checking = job.mode === 'check';
  const checkErrors = new Map<number, string[]>();
  if (checking) {
    const candidates = sources.flatMap(({ segment }, index) =>
      animated && segment.scene?.code ? [{ index, code: segment.scene.code }] : [],
    );
    for (const { index, code } of candidates) checkErrors.set(index, staticCheck(code));
    const typed = typecheckScenes(
      candidates
        .filter(({ index }) => checkErrors.get(index)!.length === 0)
        .map(({ index, code }) => ({ name: `layar-${index}`, code })),
    );
    for (const [name, errors] of typed) checkErrors.set(Number(name.replace('layar-', '')), errors);
  }
  const directedOf = (segment: SmVideoSegment, index: number) => {
    const scene = segment.scene;
    if (!animated || !scene?.code) return null;
    if (checking) return checkErrors.get(index)?.length === 0 ? scene : null;
    return scene.status === 'ok' ? scene : null;
  };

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
    const hold = directedOf(segment, index)?.hold ?? 0;
    const durationInFrames = Math.ceil(
      Math.max(MIN_SEGMENT_SEC, clip.seconds + PAUSE_SEC + hold) * SM_VIDEO.fps,
    );
    const words = captionWords(clip.words, segment.narration);
    const visual = animated ? resolveVisual(segment, library, kind === 'cta') : null;
    const cues = visual ? cueFrames(visual, words, durationInFrames) : [];
    const directed = directedOf(segment, index);
    const sceneJs = directed ? compileScene(directed.code) : null;
    const startSec = startFrame / SM_VIDEO.fps;
    speech.push([startSec, startSec + clip.seconds]);
    if (index > 0) soundCues.push({ at: startSec, kind: 'whoosh' });
    if (directed) {
      // The scene's own sounds, on its words.
      for (const sound of directed.sounds) {
        const frame = wordFrame(words, sound.word, sound.occurrence);
        if (frame === null) continue;
        soundCues.push({
          at: Math.max(0, startSec + frame / SM_VIDEO.fps + sound.offset),
          kind: sound.sound,
        });
      }
    } else
      cues.forEach((frame, cueIndex) => {
        const at = startSec + frame / SM_VIDEO.fps;
        soundCues.push({ at, kind: 'pop' });
        if (cueIndex === 0 && visual?.scene === 'angka')
          soundCues.push({ at: at + COUNT_SEC, kind: 'ding' });
      });
    startFrame += durationInFrames;
    return {
      kind,
      number,
      segment,
      clip,
      durationInFrames,
      words,
      visual,
      cues,
      sceneJs,
      directed,
    };
  });
  const totalSec = startFrame / SM_VIDEO.fps;

  let soundFile: string | null = null;
  if ((job.music ?? true) && !checking) {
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
      heading: entry.segment.heading,
      text: entry.segment.text,
      audioSrc: `${url}/${encodeURIComponent(entry.clip.name)}`,
      durationInFrames: entry.durationInFrames,
      words: entry.words,
      visual: entry.visual,
      cues: entry.cues,
      sceneJs: entry.sceneJs,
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

    if (checking) {
      const checks = await checkStills(job, inputProps, timeline, checkErrors);
      onProgress(1);
      return { videoFile: '', thumbnailFile: '', durationSec: 0, checks };
    }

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

    const hook = timeline[0]!;
    const thumbnailFile = await renderCover(
      job,
      coverProps(
        job,
        recipe,
        library,
        hook.sceneJs
          ? { js: hook.sceneJs, words: hook.words, duration: hook.durationInFrames }
          : null,
      ),
    );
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
