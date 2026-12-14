import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  and,
  eq,
  inArray,
  isNotNull,
  pmSmCampaigns,
  pmSmRenders,
  type Database,
  type DatabaseExecutor,
  type PmSmRenderRow,
} from '@ai-preneur/database';
import { SM_BACKDROPS, SM_PALETTES, type SmVideoRecipe } from '@ai-preneur/shared';
import { RENDER_CLI_PATH, type RenderJob, type RenderResult } from '@ai-preneur/video';

import type { VideoConfig } from '../../../config/env.js';
import type { Logger } from '../../../core/logger.js';
import { campaignMediaPrefix, type MediaStorage } from '../../../core/media-storage.js';
import { openContentReview, raiseContentIssue, type SmRenderLook } from './sm.content.js';
import { loadLibrary } from './sm.illustrations.js';
import { renderTheme } from './sm.themes.js';
import { createSmRepository } from './sm.repository.js';

const POLL_MS = 5_000;
const RENDER_TIMEOUT_MS = 25 * 60_000;
/** The render keeps the server usable: lowest CPU priority. */
/** The render's theme: an AI theme (loaded now; deleted → default) or a built-in palette. */
async function renderLook(
  db: Database,
  stored: string | undefined,
  backdropChoice?: string,
): Promise<Pick<RenderJob, 'palette' | 'theme' | 'backdrop'>> {
  const backdrop = SM_BACKDROPS.find((name) => name === backdropChoice);
  const theme = await renderTheme(db, stored);
  if (theme) return { theme, ...(backdrop ? { backdrop } : {}) };
  const palette = SM_PALETTES.find((name) => name === stored);
  return { ...(palette ? { palette } : {}), ...(backdrop ? { backdrop } : {}) };
}

const NICE = '19';
/** Content due this soon renders even outside the off-peak hours. */
const URGENT_WITHIN_MS = 48 * 3_600_000;

export interface RenderWorker {
  start(): void;
  stop(): Promise<void>;
  /** Check the queue now (a render was just requested). */
  wake(): void;
  /**
   * Makes the cover of a finished render again from its (updated) recipe — the video is
   * kept. Runs now, beside the queue (a still image takes seconds).
   */
  refreshCover(renderId: string): Promise<void>;
}

/** Turns render failures into a message the owner can act on. */
function friendlyError(raw: string): string {
  const message = raw.trim().slice(0, 600) || 'Render gagal tanpa pesan.';
  if (/speech\.platform\.bing|403|websocket|wss:/i.test(message))
    return `Suara narasi (Edge TTS) tidak bisa dihubungi: ${message}`;
  if (/browser|chrome|libnss|shared librar/i.test(message))
    return `Browser untuk render tidak bisa dijalankan di server: ${message}`;
  return message;
}

/**
 * Renders campaign videos one at a time in a child process (`nice 19`), so a render can
 * never take the API down with it. Finished files go to media storage under the
 * campaign; renders of cancelled campaigns are stopped and their files removed.
 */
export function createRenderWorker(deps: {
  db: Database;
  logger: Logger;
  media: MediaStorage;
  config: VideoConfig;
}): RenderWorker {
  const { db, logger, media, config } = deps;
  const repo = createSmRepository(db);
  let timer: NodeJS.Timeout | null = null;
  let busy = false;
  let stopped = true;
  let child: ChildProcess | null = null;

  /** Removes the files of renders whose campaign was cancelled. */
  async function sweepCancelled(): Promise<void> {
    const rows = await db
      .select({ id: pmSmRenders.id, campaignId: pmSmRenders.campaignId })
      .from(pmSmRenders)
      .innerJoin(pmSmCampaigns, eq(pmSmCampaigns.id, pmSmRenders.campaignId))
      .where(and(eq(pmSmCampaigns.status, 'cancelled'), isNotNull(pmSmRenders.videoKey)));
    if (rows.length === 0) return;
    for (const campaignId of new Set(rows.map((row) => row.campaignId)))
      await media.remove(campaignMediaPrefix(campaignId));
    await db
      .update(pmSmRenders)
      .set({ videoKey: null, thumbnailKey: null })
      .where(
        inArray(
          pmSmRenders.id,
          rows.map((row) => row.id),
        ),
      );
  }

  /** A content video finished (or failed): the owner reviews it, or decides. */
  async function contentRendered(
    tx: DatabaseExecutor,
    render: PmSmRenderRow,
    failure: string | null,
  ): Promise<void> {
    if (render.kind !== 'content' || !render.contentId) return;
    const txSm = createSmRepository(tx);
    const content = await txSm.findContentForUpdate(render.contentId);
    if (!content || content.renderId !== render.id || content.status !== 'rendering') return;
    const campaign = await txSm.findCampaign(content.campaignId);
    if (!campaign || campaign.status !== 'running') return;
    if (failure)
      await raiseContentIssue(tx, campaign, content, 'failed', `Video gagal dibuat: ${failure}`);
    else await openContentReview(tx, campaign, content);
  }

  /**
   * The content's earlier rendered versions, once this render is the one it shows: their
   * file keys are cleared here, the files removed after the commit.
   */
  async function olderVersions(
    tx: DatabaseExecutor,
    render: PmSmRenderRow,
  ): Promise<PmSmRenderRow[]> {
    if (render.kind !== 'content' || !render.contentId) return [];
    const txSm = createSmRepository(tx);
    const content = await txSm.findContentForUpdate(render.contentId);
    if (content?.renderId !== render.id) return [];
    const older = (await txSm.renderFilesOfContent(render.contentId)).filter(
      (row) => row.id !== render.id,
    );
    for (const row of older)
      await txSm.updateRender(row.id, { videoKey: null, thumbnailKey: null });
    return older;
  }

  /** Outside the off-peak hours only content due within 48 h is rendered. */
  function contentDueBefore(now = new Date()): Date | null {
    const hours = config.renderHours;
    if (!hours) return null;
    const hour = (now.getUTCHours() + 7) % 24;
    const inWindow =
      hours.start < hours.end
        ? hour >= hours.start && hour < hours.end
        : hour >= hours.start || hour < hours.end;
    return inWindow ? null : new Date(now.getTime() + URGENT_WITHIN_MS);
  }

  async function campaignLabel(render: PmSmRenderRow): Promise<string> {
    const [campaign] = await db
      .select({ username: pmSmCampaigns.accountUsername })
      .from(pmSmCampaigns)
      .where(eq(pmSmCampaigns.id, render.campaignId));
    return campaign?.username ? `@${campaign.username}` : '';
  }

  function runChild(jobFile: string, render: PmSmRenderRow, track = true): Promise<RenderResult> {
    return new Promise((resolve, reject) => {
      const proc = spawn('nice', ['-n', NICE, process.execPath, RENDER_CLI_PATH, jobFile], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      if (track) child = proc;
      let stdout = '';
      let lastError = '';
      let lastSaved = 0;
      const timeout = setTimeout(() => {
        lastError = 'Render melebihi batas waktu 25 menit.';
        proc.kill('SIGKILL');
      }, RENDER_TIMEOUT_MS);

      proc.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      proc.stderr.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString().split('\n')) {
          const progress = /^progress ([\d.]+)/.exec(line);
          if (progress) {
            if (!track) continue;
            const percent = Math.round(Number(progress[1]) * 100);
            if (percent - lastSaved >= 5) {
              lastSaved = percent;
              void (async () => {
                const current = await repo.findRender(render.id);
                if (!current || current.status === 'cancelled') proc.kill('SIGTERM');
                else await repo.updateRender(render.id, { progress: percent });
              })();
            }
          } else if (line.startsWith('error ')) lastError = line.slice(6);
          else if (line.trim() && !lastError) lastError = line.trim();
        }
      });
      proc.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      proc.on('close', (code) => {
        clearTimeout(timeout);
        if (track) child = null;
        if (code === 0) {
          const last = stdout.trim().split('\n').at(-1) ?? '';
          try {
            resolve(JSON.parse(last) as RenderResult);
          } catch {
            reject(new Error('Hasil render tidak terbaca.'));
          }
        } else reject(new Error(lastError || `Proses render berhenti (kode ${code}).`));
      });
    });
  }

  async function execute(render: PmSmRenderRow): Promise<void> {
    const workDir = await mkdtemp(join(tmpdir(), 'aip-render-'));
    const started = Date.now();
    try {
      const voice = render.voice as SmRenderLook;
      const job: RenderJob = {
        recipe: render.recipe as SmVideoRecipe,
        voice: { voice: voice.voice, rate: voice.rate, pitch: voice.pitch },
        label: await campaignLabel(render),
        tts: config.tts,
        workDir,
        browserExecutable: config.browserExecutable,
        concurrency: config.concurrency,
        ...(await renderLook(db, voice.palette, voice.backdrop)),
        music: voice.music ?? true,
        library: await loadLibrary(db),
      };
      const jobFile = join(workDir, 'job.json');
      await writeFile(jobFile, JSON.stringify(job));
      const result = await runChild(jobFile, render);

      const current = await repo.findRender(render.id);
      if (!current || current.status === 'cancelled') return;
      const prefix = join(campaignMediaPrefix(render.campaignId), render.id);
      const videoKey = join(prefix, 'video.mp4');
      const thumbnailKey = join(prefix, 'thumbnail.jpg');
      const sizeBytes = await media.put(videoKey, result.videoFile);
      await media.put(thumbnailKey, result.thumbnailFile);
      const replaced = await db.transaction(async (tx) => {
        const txSm = createSmRepository(tx);
        await txSm.updateRender(render.id, {
          status: 'succeeded',
          progress: 100,
          videoKey,
          thumbnailKey,
          sizeBytes,
          durationSec: Math.round(result.durationSec),
          finishedAt: new Date(),
        });
        await contentRendered(tx, render, null);
        return olderVersions(tx, render);
      });
      // Earlier versions of this content's video can no longer be watched: their files go.
      for (const old of replaced)
        await media
          .remove(join(campaignMediaPrefix(old.campaignId), old.id))
          .catch((error: unknown) =>
            logger.warn('Old video version not removed', { renderId: old.id, error }),
          );
      logger.info('Video rendered', {
        renderId: render.id,
        seconds: Math.round((Date.now() - started) / 1000),
        sizeBytes,
      });
    } catch (error) {
      const current = await repo.findRender(render.id);
      if (current?.status === 'cancelled') return;
      const message = friendlyError(error instanceof Error ? error.message : String(error));
      logger.warn('Video render failed', { renderId: render.id, message });
      await db.transaction(async (tx) => {
        await createSmRepository(tx).updateRender(render.id, {
          status: 'failed',
          errorMessage: message,
          finishedAt: new Date(),
        });
        await contentRendered(tx, render, message);
      });
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  async function refreshCover(renderId: string): Promise<void> {
    const render = await repo.findRender(renderId);
    if (!render || render.status !== 'succeeded' || !render.videoKey)
      throw new Error('Video belum jadi, cover tidak bisa dibuat ulang.');
    const workDir = await mkdtemp(join(tmpdir(), 'aip-cover-'));
    try {
      const voice = render.voice as SmRenderLook;
      const job: RenderJob = {
        recipe: render.recipe as SmVideoRecipe,
        voice: { voice: voice.voice, rate: voice.rate, pitch: voice.pitch },
        label: await campaignLabel(render),
        tts: config.tts,
        workDir,
        browserExecutable: config.browserExecutable,
        concurrency: 1,
        ...(await renderLook(db, voice.palette, voice.backdrop)),
        music: voice.music ?? true,
        library: await loadLibrary(db),
        mode: 'cover',
      };
      const jobFile = join(workDir, 'job.json');
      await writeFile(jobFile, JSON.stringify(job));
      const result = await runChild(jobFile, render, false).catch((error: unknown) => {
        throw new Error(friendlyError(error instanceof Error ? error.message : String(error)));
      });
      const thumbnailKey =
        render.thumbnailKey ??
        join(campaignMediaPrefix(render.campaignId), render.id, 'thumbnail.jpg');
      await media.put(thumbnailKey, result.thumbnailFile);
      if (!render.thumbnailKey) await repo.updateRender(render.id, { thumbnailKey });
      logger.info('Video cover refreshed', { renderId });
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  async function tick(): Promise<void> {
    if (busy || stopped) return;
    busy = true;
    try {
      await sweepCancelled();
      for (;;) {
        if (stopped) break;
        const render = await repo.claimNextRender(contentDueBefore());
        if (!render) break;
        await execute(render);
      }
    } catch (error) {
      logger.error('Render worker tick failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      busy = false;
    }
  }

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      void tick().finally(schedule);
    }, POLL_MS);
  };

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      void repo
        .recoverStaleRenders('Render terhenti karena server dimulai ulang. Silakan minta ulang.')
        .then((count) => {
          if (count > 0) logger.warn('Stale video renders marked failed', { count });
        })
        .finally(schedule);
      logger.info('Video render worker started', {
        tts: config.tts,
        concurrency: config.concurrency,
      });
    },
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      child?.kill('SIGTERM');
    },
    wake() {
      void tick();
    },
    refreshCover,
  };
}
