import type { Database, PmSmCampaignRow, PmSmContentRow } from '@ai-preneur/database';
import {
  SM_PRODUCTION_LEAD_DAYS,
  SM_REVIEW_DEADLINE_MINUTES,
  SM_REVIEW_REMINDER_DAYS,
  type SmVideoRecipe,
} from '@ai-preneur/shared';

import type { Logger } from '../../../core/logger.js';
import type { MediaStorage } from '../../../core/media-storage.js';
import { PublishError, type SocialMediaLookup } from '../../social-media/index.js';
import { createPmRepository } from '../pm.repository.js';
import { queueJob } from '../pm.workflow.js';
import { campaignFinished } from './sm.jobs.js';
import { raiseContentIssue, remindContentReview } from './sm.content.js';
import { createSmRepository } from './sm.repository.js';
import { createMediaStorageService, removeContentMedia } from './sm.storage.js';

const TICK_MS = 60_000;
const FOREVER = new Date('9999-12-31T00:00:00Z');
const DAY_MS = 86_400_000;
/** A failed Creator / evaluation job is retried after this long. */
export const JOB_RETRY_AFTER_MS = 60 * 60_000;
const PUBLISH_MAX_ATTEMPTS = 3;
const PUBLISH_TIMEOUT_MS = 20 * 60_000;
/** An approved content this late (server was down) is not posted any more. */
const PUBLISH_LATE_LIMIT_MS = 6 * 3_600_000;
/** The week's numbers are read this long after the week ends. */
const EVALUATION_DELAY_MS = DAY_MS;
/** Retention clean-up of stored videos. */
const SWEEP_EVERY_MS = 60 * 60_000;

export interface CampaignRunner {
  start(): void;
  stop(): Promise<void>;
  /** Run the checks now (e.g. right after an approval). */
  wake(): void;
}

const retryDelay = (attempt: number) => 5 * 60_000 * 3 ** (attempt - 1);

/**
 * Drives running campaigns, once a minute: starts the Creator about a week ahead, reminds
 * the owner H-3, postpones what is not approved 30 minutes before its time, posts the
 * approved videos at their time (crash-safe like the Publisher), removes posted video
 * files, and queues the weekly evaluation.
 */
export function createCampaignRunner(deps: {
  db: Database;
  logger: Logger;
  social: Pick<SocialMediaLookup, 'publishInstagramReel' | 'recoverInstagramReel'>;
  media: MediaStorage;
  /** Public link of a render's cover for Instagram, or null (posted without a cover). */
  coverUrl: (renderId: string) => string | null;
  /** Wakes the PM HQ worker after a job was queued. */
  wakeAi: () => void;
}): CampaignRunner {
  const { db, logger, social, media, wakeAi } = deps;
  const sm = createSmRepository(db);
  const pm = createPmRepository(db);
  let timer: NodeJS.Timeout | null = null;
  let stopped = true;
  let busy = false;
  let shutdown = new AbortController();
  let lastSweep = 0;
  const storage = createMediaStorageService({ db, logger, media });

  async function jobAllowed(projectId: string, kind: 'sm_produce' | 'sm_evaluation') {
    const last = await pm.lastJob(projectId, kind);
    if (!last) return true;
    if (last.status === 'queued' || last.status === 'running') return false;
    if (last.status === 'failed')
      return Date.now() - (last.finishedAt ?? last.createdAt).getTime() > JOB_RETRY_AFTER_MS;
    return true;
  }

  async function queue(projectId: string, kind: 'sm_produce' | 'sm_evaluation') {
    if (!(await jobAllowed(projectId, kind))) return false;
    await queueJob(db, { projectId, kind, requestedById: null });
    return true;
  }

  // ---- Production ----

  async function produce(now: Date): Promise<boolean> {
    const due = await sm.dueContents(
      ['planned'],
      new Date(now.getTime() + SM_PRODUCTION_LEAD_DAYS * DAY_MS),
    );
    for (const { content } of due) await sm.updateContent(content.id, { status: 'scripting' });
    let queued = false;
    const waiting = await sm.dueContents(['scripting'], FOREVER);
    for (const projectId of new Set(waiting.map((row) => row.campaign.projectId)))
      queued = (await queue(projectId, 'sm_produce')) || queued;
    return queued;
  }

  // ---- Review: H-3 reminder, deadline ----

  async function review(now: Date): Promise<void> {
    const remind = await sm.dueContents(
      ['review'],
      new Date(now.getTime() + SM_REVIEW_REMINDER_DAYS * DAY_MS),
    );
    for (const { content, campaign } of remind) {
      if (content.remindedAt) continue;
      await db.transaction((tx) => remindContentReview(tx, campaign, content));
    }
    const late = await sm.dueContents(
      ['planned', 'scripting', 'rendering', 'review'],
      new Date(now.getTime() + SM_REVIEW_DEADLINE_MINUTES * 60_000),
    );
    for (const { content, campaign } of late) {
      await db.transaction(async (tx) => {
        const current = await createSmRepository(tx).findContentForUpdate(content.id);
        if (!current || !['planned', 'scripting', 'rendering', 'review'].includes(current.status))
          return;
        await raiseContentIssue(
          tx,
          campaign,
          current,
          'postponed',
          current.status === 'review'
            ? `Belum disetujui ${SM_REVIEW_DEADLINE_MINUTES} menit sebelum jadwal, jadi tidak diunggah.`
            : `Video belum siap ${SM_REVIEW_DEADLINE_MINUTES} menit sebelum jadwal, jadi tidak diunggah.`,
        );
      });
      logger.info('Social content postponed', { contentId: content.id, ref: content.ref });
    }
  }

  // ---- Publishing ----

  async function markPublished(
    content: PmSmContentRow,
    result: { externalMediaId: string; externalUrl: string | null },
  ): Promise<void> {
    await sm.updateContent(content.id, {
      status: 'published',
      externalMediaId: result.externalMediaId,
      externalUrl: result.externalUrl,
      publishedAt: new Date(),
      errorMessage: null,
      nextAttemptAt: null,
    });
    await pm.resolveDecision(content.id, 'approved', null);
    logger.info('Social content published', { contentId: content.id, ref: content.ref });
    // Retention 0 (default): the video is removed once it is on every target platform;
    // longer periods are applied by the hourly sweep.
    if ((await storage.retentionDays()) === 0)
      await removeContentMedia(db, media, content).catch((error: unknown) =>
        logger.warn('Removing posted video failed', { contentId: content.id, error }),
      );
  }

  async function publishFailed(
    campaign: PmSmCampaignRow,
    content: PmSmContentRow,
    error: unknown,
  ): Promise<void> {
    const message =
      error instanceof Error ? error.message : 'Terjadi kesalahan tak terduga saat mengunggah.';
    const attempts = content.publishAttempts + 1;
    const retryable = error instanceof PublishError ? error.retryable : true;
    logger.warn('Social content publish failed', { contentId: content.id, attempts, message });
    if (retryable && attempts < PUBLISH_MAX_ATTEMPTS) {
      await sm.updateContent(content.id, {
        status: 'approved',
        publishAttempts: attempts,
        errorMessage: message.slice(0, 1000),
        nextAttemptAt: new Date(Date.now() + retryDelay(attempts)),
        containerId: null,
        publishRequestedAt: null,
      });
      return;
    }
    await db.transaction(async (tx) => {
      await createSmRepository(tx).updateContent(content.id, { publishAttempts: attempts });
      await raiseContentIssue(
        tx,
        campaign,
        content,
        'failed',
        `Gagal diunggah ke Instagram: ${message}`,
      );
    });
  }

  async function publishOne(campaign: PmSmCampaignRow, content: PmSmContentRow): Promise<void> {
    const recipe = content.recipe as SmVideoRecipe | null;
    const render = content.renderId ? await sm.findRender(content.renderId) : undefined;
    if (!campaign.accountId || !recipe || !render?.videoKey) {
      await db.transaction((tx) =>
        raiseContentIssue(
          tx,
          campaign,
          content,
          'failed',
          'Video atau akun Instagram tidak tersedia.',
        ),
      );
      return;
    }
    const claimed = await db.transaction(async (tx) => {
      const current = await createSmRepository(tx).findContentForUpdate(content.id);
      if (current?.status !== 'approved') return false;
      await createSmRepository(tx).updateContent(content.id, {
        status: 'publishing',
        publishStartedAt: new Date(),
        containerId: null,
        publishRequestedAt: null,
      });
      return true;
    });
    if (!claimed) return;

    const controller = new AbortController();
    const abort = () => controller.abort();
    shutdown.signal.addEventListener('abort', abort);
    const timeout = setTimeout(abort, PUBLISH_TIMEOUT_MS);
    try {
      const result = await social.publishInstagramReel(
        campaign.accountId,
        {
          filePath: media.path(render.videoKey),
          coverUrl: render.thumbnailKey ? deps.coverUrl(render.id) : null,
          caption: recipe.caption,
          hashtags: recipe.hashtags,
          label: `${content.ref} ${content.title}`,
        },
        {
          signal: controller.signal,
          onContainerCreated: (containerId) => sm.updateContent(content.id, { containerId }),
          onPublishRequested: () =>
            sm.updateContent(content.id, { publishRequestedAt: new Date() }),
          onProgress: () => undefined,
        },
      );
      await markPublished(content, result);
    } catch (error) {
      if (shutdown.signal.aborted) return; // recovered on the next start
      const current = await sm.findContent(content.id);
      if (current?.publishRequestedAt) {
        // The publish request may have gone through: never post twice.
        await recover(campaign, current);
        return;
      }
      await publishFailed(campaign, current ?? content, error);
    } finally {
      clearTimeout(timeout);
      shutdown.signal.removeEventListener('abort', abort);
    }
  }

  /** A content left "publishing" (crash, lost answer): find out whether it is on Instagram. */
  async function recover(campaign: PmSmCampaignRow, content: PmSmContentRow): Promise<void> {
    if (!content.publishRequestedAt || !content.containerId || !campaign.accountId) {
      await sm.updateContent(content.id, { status: 'approved', nextAttemptAt: null });
      return;
    }
    const recipe = content.recipe as SmVideoRecipe | null;
    try {
      const outcome = await social.recoverInstagramReel(campaign.accountId, {
        containerId: content.containerId,
        caption: recipe?.caption ?? '',
        hashtags: recipe?.hashtags ?? [],
        since: content.publishStartedAt ?? content.publishRequestedAt,
      });
      if (outcome.state === 'published') return markPublished(content, outcome.result);
      if (outcome.state === 'not_published')
        return publishFailed(
          campaign,
          content,
          new PublishError('Unggahan terputus.', { retryable: true }),
        );
    } catch (error) {
      logger.warn('Social content recovery failed', { contentId: content.id, error });
    }
    await db.transaction((tx) =>
      raiseContentIssue(
        tx,
        campaign,
        content,
        'failed',
        'Status unggahan tidak pasti (koneksi terputus saat memublikasikan). Periksa Instagram sebelum menjadwalkan ulang.',
      ),
    );
  }

  async function publish(now: Date): Promise<void> {
    for (const { content, campaign } of await sm.dueContents(['approved'], now)) {
      if (stopped) return;
      if (content.nextAttemptAt && content.nextAttemptAt > now) continue;
      if (
        now.getTime() - content.scheduledAt.getTime() > PUBLISH_LATE_LIMIT_MS &&
        !content.nextAttemptAt
      ) {
        await db.transaction((tx) =>
          raiseContentIssue(
            tx,
            campaign,
            content,
            'postponed',
            'Jadwalnya terlewat (server tidak berjalan saat itu). Jadwalkan ulang.',
          ),
        );
        continue;
      }
      await publishOne(campaign, content);
    }
  }

  // ---- Evaluation ----

  async function evaluate(now: Date): Promise<boolean> {
    let queued = false;
    for (const campaign of await sm.campaignsWithStatus('running')) {
      const week = campaign.evaluatedWeek + 1;
      const weekEnd = Date.parse(`${campaign.startDate}T00:00:00+07:00`) + week * 7 * DAY_MS;
      const contents = await sm.listContents(campaign.id);
      const lastPosted = Math.max(0, ...contents.map((c) => c.publishedAt?.getTime() ?? 0));
      const finished =
        campaignFinished(contents) && now.getTime() - lastPosted >= EVALUATION_DELAY_MS;
      if (now.getTime() >= weekEnd + EVALUATION_DELAY_MS || finished)
        queued = (await queue(campaign.projectId, 'sm_evaluation')) || queued;
    }
    return queued;
  }

  async function tick(): Promise<void> {
    if (busy || stopped) return;
    busy = true;
    try {
      const now = new Date();
      const produced = await produce(now);
      await review(now);
      const evaluated = await evaluate(now);
      if (produced || evaluated) wakeAi();
      await publish(now);
      if (now.getTime() - lastSweep >= SWEEP_EVERY_MS) {
        lastSweep = now.getTime();
        await storage.sweep(now);
      }
    } catch (error) {
      logger.error('Campaign runner tick failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      busy = false;
    }
  }

  async function recoverInterrupted(): Promise<void> {
    for (const { content, campaign } of await sm.dueContents(['publishing'], FOREVER))
      await recover(campaign, content);
  }

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => void tick().finally(schedule), TICK_MS);
  };

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      shutdown = new AbortController();
      void recoverInterrupted()
        .catch((error: unknown) => logger.error('Campaign publish recovery failed', { error }))
        .then(() => tick())
        .finally(schedule);
      logger.info('Social campaign runner started');
    },
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      shutdown.abort();
    },
    wake() {
      void tick();
    },
  };
}
