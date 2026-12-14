import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Database, PmSmCampaignRow, PmSmContentRow } from '@ai-preneur/database';
import {
  needsDirection,
  recipeScreens,
  SM_PALETTE_COLORS,
  SM_PALETTES,
  type SmDirectedScene,
  type SmPaletteColors,
  type SmVideoRecipe,
  type SmVideoSegment,
} from '@ai-preneur/shared';
import {
  kitPromptMaterial,
  missingPictures,
  PictureLibrary,
  RENDER_CLI_PATH,
  type RenderJob,
  type RenderResult,
} from '@ai-preneur/video';

import type { VideoConfig } from '../../../config/env.js';
import type { Logger } from '../../../core/logger.js';
import type { PmAi } from '../ai/pm-ai.js';
import type { SmDirectedDraft, SmDirectorScreen } from '../ai/sm-director.js';
import { campaignRenderLook } from './sm.content.js';
import { drawMissingPictures, loadLibrary } from './sm.illustrations.js';
import { renderTheme } from './sm.themes.js';
import type { VideoRepo } from './sm.video-repo.js';

/** Fix rounds after the first write when the check finds problems. */
const FIX_ROUNDS = 2;
const CHECK_TIMEOUT_MS = 10 * 60_000;

const screenLabel = (recipe: SmVideoRecipe, index: number) =>
  index === 0 ? 'Hook' : index === recipe.points.length + 1 ? 'CTA' : `Poin ${index}`;

/** The recipe with screen `index` replaced. */
export function withScreen(
  recipe: SmVideoRecipe,
  index: number,
  segment: SmVideoSegment,
): SmVideoRecipe {
  if (index === 0) return { ...recipe, hook: segment };
  if (index === recipe.points.length + 1) return { ...recipe, cta: segment };
  return {
    ...recipe,
    points: recipe.points.map((point, at) => (at === index - 1 ? segment : point)),
  };
}

async function campaignPalette(db: Database, campaign: PmSmCampaignRow): Promise<SmPaletteColors> {
  const stored = campaignRenderLook(campaign).palette;
  const theme = await renderTheme(db, stored);
  if (theme) return theme.colors;
  const key = SM_PALETTES.find((name) => name === stored) ?? 'ungu';
  return SM_PALETTE_COLORS[key];
}

/** Runs the scene check (render CLI, `check` mode) in a low-priority child process. */
async function runCheck(
  config: VideoConfig,
  recipe: SmVideoRecipe,
  library: Awaited<ReturnType<typeof loadLibrary>>,
  palette: SmPaletteColors,
): Promise<Map<number, string[]>> {
  const workDir = await mkdtemp(join(tmpdir(), 'aip-adegan-'));
  try {
    const job: RenderJob = {
      recipe,
      voice: { voice: 'id-ID-ArdiNeural', rate: 0, pitch: 0 },
      label: '',
      // Timing estimates are enough to test the code (no network, fast).
      tts: 'silent',
      workDir,
      browserExecutable: config.browserExecutable,
      concurrency: 1,
      theme: { colors: palette },
      music: false,
      library,
      mode: 'check',
    };
    const jobFile = join(workDir, 'job.json');
    await writeFile(jobFile, JSON.stringify(job));
    const result = await new Promise<RenderResult>((resolve, reject) => {
      const proc = spawn('nice', ['-n', '19', process.execPath, RENDER_CLI_PATH, jobFile], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let lastError = '';
      const timeout = setTimeout(() => {
        lastError = 'Cek adegan melebihi batas waktu.';
        proc.kill('SIGKILL');
      }, CHECK_TIMEOUT_MS);
      proc.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
      proc.stderr.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString().split('\n'))
          if (line.startsWith('error ')) lastError = line.slice(6);
      });
      proc.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      proc.on('close', (code) => {
        clearTimeout(timeout);
        if (code !== 0) {
          reject(new Error(lastError || `Cek adegan berhenti (kode ${code}).`));
          return;
        }
        try {
          resolve(JSON.parse(stdout.trim().split('\n').at(-1) ?? '') as RenderResult);
        } catch {
          reject(new Error('Hasil cek adegan tidak terbaca.'));
        }
      });
    });
    return new Map((result.checks ?? []).map((check) => [check.screen, check.errors]));
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/**
 * Sutradara Adegan for one content: writes the scenes its screens still need (new plans,
 * or "Tulis ulang adegan"), checks them, lets the AI fix what fails (2 rounds), and keeps
 * the template scene for what still fails. Pictures the scenes name that the library
 * lacks are drawn; the result is mirrored to the scene repository. Returns the recipe
 * with every screen settled (`ok` or `fallback`).
 */
export async function directContent(deps: {
  db: Database;
  ai: PmAi;
  logger: Logger;
  config: VideoConfig;
  repo: VideoRepo | null;
  campaign: PmSmCampaignRow;
  content: PmSmContentRow;
  projectTitle: string;
  recipe: SmVideoRecipe;
  signal: AbortSignal;
  /** What it is doing now, for the UI. */
  onProgress?: (text: string) => void;
}): Promise<{ recipe: SmVideoRecipe; meta: Record<string, unknown> }> {
  const { db, ai, logger, config, campaign, content, signal } = deps;
  const report = deps.onProgress ?? (() => undefined);
  let recipe = deps.recipe;
  const screens = recipeScreens(recipe);
  const targets = screens.flatMap((segment, index) => (needsDirection(segment) ? [index] : []));
  if (targets.length === 0) return { recipe, meta: {} };

  const started = Date.now();
  const palette = await campaignPalette(db, campaign);
  let library = await loadLibrary(db);
  const pictures = new PictureLibrary(library).names();
  const kit = await kitPromptMaterial();

  const drafts = new Map<number, SmDirectedDraft>();
  const errors = new Map<number, string[]>();
  const asked = (index: number, mode: 'write' | 'fix'): SmDirectorScreen => {
    const segment = screens[index]!;
    const previous =
      mode === 'fix'
        ? { code: drafts.get(index)?.code ?? '', errors: errors.get(index) ?? [] }
        : segment.scene?.code && segment.scene.note
          ? { code: segment.scene.code, errors: [] }
          : null;
    return {
      index,
      label: screenLabel(recipe, index),
      heading: segment.heading,
      text: segment.text,
      narration: segment.narration,
      plan: segment.plan ?? '',
      note: segment.scene?.note ?? null,
      previous,
    };
  };

  const rounds: Record<string, unknown>[] = [];
  let todo = targets;
  for (let round = 0; round <= FIX_ROUNDS && todo.length > 0; round++) {
    const mode = round === 0 ? 'write' : 'fix';
    report(
      mode === 'write'
        ? `Menulis adegan ${todo.length} layar…`
        : `Memperbaiki ${todo.length} layar (putaran ${round} dari ${FIX_ROUNDS})…`,
    );
    try {
      const { scenes, meta } = await ai.smDirector(
        {
          title: content.title,
          palette,
          screens: todo.map((index) => asked(index, mode)),
          pictures,
          kit,
          mode,
        },
        signal,
      );
      rounds.push({ mode, screens: todo.length, ...meta });
      for (const [index, draft] of scenes) drafts.set(index, draft);
    } catch (error) {
      // A failed fix round keeps the drafts we have; a failed first write has nothing.
      if (signal.aborted) throw error;
      logger.warn('Sutradara Adegan failed', {
        contentId: content.id,
        round,
        message: error instanceof Error ? error.message : String(error),
      });
      rounds.push({ mode, failed: error instanceof Error ? error.message : String(error) });
      if (round === 0) break;
    }
    for (const index of todo)
      if (!drafts.has(index)) errors.set(index, ['AI tidak menulis adegan ini.']);
    const checkable = todo.filter((index) => drafts.has(index));
    if (checkable.length === 0) break;
    // Only the screens being checked carry code.
    let checkRecipe = recipe;
    screens.forEach((segment, index) => {
      const draft = checkable.includes(index) ? drafts.get(index) : undefined;
      const { scene: _scene, ...rest } = segment;
      checkRecipe = withScreen(
        checkRecipe,
        index,
        draft ? { ...rest, scene: { status: 'ok', version: 0, ...draft } } : rest,
      );
    });
    // Pictures the drafts name that the library lacks: drawn first, so the check (and
    // the video) show them instead of a word badge.
    const missing = missingPictures(checkRecipe, new PictureLibrary(library));
    if (missing.length > 0) {
      report(`Menggambar ${missing.length} ilustrasi yang belum ada…`);
      await drawMissingPictures({
        db,
        ai,
        logger,
        library: new PictureLibrary(library),
        recipes: [{ recipe: checkRecipe, context: content.title }],
        signal,
      });
      library = await loadLibrary(db);
    }
    report(`Mengecek adegan ${checkable.length} layar…`);
    let results: Map<number, string[]>;
    try {
      results = await runCheck(config, checkRecipe, library, palette);
    } catch (error) {
      const message = `Cek adegan gagal dijalankan: ${error instanceof Error ? error.message : String(error)}`;
      logger.warn('Scene check failed to run', { contentId: content.id, message });
      for (const index of checkable) errors.set(index, [message]);
      break;
    }
    for (const index of checkable) errors.set(index, results.get(index) ?? ['Tidak ikut dicek.']);
    todo = checkable.filter((index) => (errors.get(index)?.length ?? 0) > 0);
  }

  for (const index of targets) {
    const segment = screens[index]!;
    const draft = drafts.get(index);
    const problems = errors.get(index) ?? [];
    const version = (segment.scene?.version ?? 0) + 1;
    // A rewrite that failed keeps the scene that worked before.
    const previous = segment.scene;
    const keepPrevious = Boolean(previous?.code && !previous.error);
    const scene: SmDirectedScene =
      draft && problems.length === 0
        ? { status: 'ok', code: draft.code, sounds: draft.sounds, hold: draft.hold, version }
        : keepPrevious && previous
          ? {
              ...previous,
              status: 'ok',
              note: undefined,
              error: `Tulis ulang gagal, adegan lama tetap dipakai: ${problems.join('; ')}`.slice(
                0,
                2000,
              ),
            }
          : {
              status: 'fallback',
              code: draft?.code ?? segment.scene?.code ?? '',
              sounds: draft?.sounds ?? [],
              hold: 0,
              version,
              error: problems.join('\n').slice(0, 2000) || 'Adegan tidak bisa dibuat.',
            };
    recipe = withScreen(recipe, index, { ...segment, scene });
  }

  // Screens left on the template scene need its pictures (not drawn earlier: most screens
  // never show them).
  const fallbacks = recipeScreens(recipe).flatMap((segment, index) =>
    segment.scene?.status === 'fallback' ? [index] : [],
  );
  if (fallbacks.length > 0) {
    let templateOnly = recipe;
    recipeScreens(recipe).forEach((segment, index) => {
      const { scene: _scene, visual, ...rest } = segment;
      templateOnly = withScreen(templateOnly, index, {
        ...rest,
        ...(fallbacks.includes(index) && visual ? { visual } : {}),
      });
    });
    report('Menggambar ilustrasi untuk adegan cadangan…');
    await drawMissingPictures({
      db,
      ai,
      logger,
      library: new PictureLibrary(await loadLibrary(db)),
      recipes: [{ recipe: templateOnly, context: content.title }],
      signal,
    });
  }

  const settled = recipeScreens(recipe);
  const ok = targets.filter((index) => settled[index]!.scene?.status === 'ok').length;
  logger.info('Scenes directed', {
    contentId: content.id,
    ok,
    total: targets.length,
    seconds: Math.round((Date.now() - started) / 1000),
  });
  if (deps.repo)
    deps.repo.save({
      projectTitle: deps.projectTitle,
      campaign,
      content,
      recipe,
      screens: targets,
    });
  return { recipe, meta: { director: rounds, ok, total: targets.length } };
}
