/**
 * Public API of the Project Manager HQ module: follows up a goal (from a Bank Idea or
 * on its own) through an AI charter, an AI delegation plan (departments, tasks,
 * mandates), HQ research tasks, owner tasks and a final report — every AI step waits
 * for the owner's confirmation in the Inbox Keputusan. See docs/project-manager-hq.md.
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Database } from '@ai-preneur/database';
import type { Router } from 'express';

import type { VideoConfig } from '../../config/env.js';
import type { AiSlot } from '../../core/ai/ai-slot.js';
import { createClaudeCliRunner } from '../../core/ai/claude-cli.runner.js';
import type { Logger } from '../../core/logger.js';
import { createMediaStorage } from '../../core/media-storage.js';
import { createBankIdeaLookup } from '../bank-idea/index.js';
import type { SocialMediaLookup } from '../social-media/index.js';
import { createPmAi, type PmAi } from './ai/pm-ai.js';
import { createPmDrafts } from './pm.drafts.js';
import { createPmRouter } from './pm.routes.js';
import { createPmService } from './pm.service.js';
import { createPmWorker, type PmWorker } from './pm.worker.js';
import { createVideoRepo } from './social/sm.video-repo.js';
import { createSmJobs } from './social/sm.jobs.js';
import { createRenderWorker, type RenderWorker } from './social/sm.render-worker.js';
import {
  createCampaignRunner as createSmCampaignRunner,
  type CampaignRunner,
} from './social/sm.runner.js';
import { createSmService } from './social/sm.service.js';
import { coverUrl, createCoverRouter } from './social/sm.cover.js';
import { createIllustrationService } from './social/sm.illustrations.js';
import { createIllustrationRouter } from './social/sm.illustrations.routes.js';
import { createStorageRouter } from './social/sm.storage.routes.js';
import { createMediaStorageService } from './social/sm.storage.js';

/** Settings the module needs, supplied by the composition root. */
export interface PmModuleConfig {
  workerIntervalMs: number;
  taskTimeoutMs: number;
  /** Same Claude Code CLI as Bank Idea (BANK_IDEA_CLAUDE_BIN / _MODEL). */
  claudeBin: string;
  claudeModel: string | null;
  /** Video render + media storage (Social Media Manager). */
  video: VideoConfig;
}

interface PmDeps {
  db: Database;
  logger: Logger;
  config: PmModuleConfig;
  /** Instagram accounts and posts for the Social Media Manager AIgent. */
  social: SocialMediaLookup;
}

function createAi(deps: Pick<PmDeps, 'config' | 'logger'>): PmAi {
  const runner = createClaudeCliRunner({
    bin: deps.config.claudeBin,
    model: deps.config.claudeModel,
    // Empty folder: the CLI has nothing of the app to read or change.
    workDir: join(tmpdir(), 'ai-preneur-pm-hq'),
    logger: deps.logger,
  });
  return createPmAi({ runner, logger: deps.logger, taskTimeoutMs: deps.config.taskTimeoutMs });
}

export function createPmModuleRouter(
  deps: PmDeps & {
    /** The running worker, or null when PM_HQ_WORKER_ENABLED=false. */
    worker: Pick<PmWorker, 'wake' | 'cancel'> | null;
    /** Shared AI slot: command drafts wait for it (with priority). */
    slot: AiSlot;
    /** The running video render worker, or null when VIDEO_RENDER_ENABLED=false. */
    renderWorker: Pick<RenderWorker, 'wake' | 'refreshCover'> | null;
    /** The campaign runner (posting, deadlines), or null without the PM HQ worker. */
    campaignRunner: Pick<CampaignRunner, 'wake'> | null;
  },
): Router {
  const media = createMediaStorage(deps.config.video.mediaDir);
  return createPmRouter({
    service: createPmService({
      db: deps.db,
      logger: deps.logger,
      ideas: createBankIdeaLookup(deps.db),
      worker: deps.worker,
      drafts: createPmDrafts({ ai: createAi(deps), slot: deps.slot, logger: deps.logger }),
      social: deps.social,
      media,
    }),
    social: createSmService({
      db: deps.db,
      logger: deps.logger,
      social: deps.social,
      worker: deps.worker,
      media,
      video: deps.config.video,
      renders: deps.renderWorker,
      runner: deps.campaignRunner,
    }),
  });
}

/** Background AI job runner. Started by server.ts when PM_HQ_WORKER_ENABLED=true. */
export function createPmHqWorker(
  deps: PmDeps & { slot: AiSlot; renderWorker: Pick<RenderWorker, 'wake' | 'refreshCover'> | null },
): PmWorker {
  const ai = createAi(deps);
  return createPmWorker({
    db: deps.db,
    logger: deps.logger,
    ai,
    ideas: createBankIdeaLookup(deps.db),
    social: createSmJobs({
      db: deps.db,
      logger: deps.logger,
      ai,
      social: deps.social,
      video: deps.config.video,
      videoRepo:
        deps.config.video.directorEnabled && deps.config.video.repoDir
          ? createVideoRepo({
              dir: deps.config.video.repoDir,
              push: deps.config.video.repoPush,
              logger: deps.logger,
            })
          : null,
      onRendersQueued: () => deps.renderWorker?.wake(),
    }),
    slot: deps.slot,
    intervalMs: deps.config.workerIntervalMs,
  });
}

/** Sistem → Penyimpanan Aset: disk usage of campaign videos and their retention. */
export function createStorageModuleRouter(deps: {
  db: Database;
  logger: Logger;
  mediaDir: string;
}): Router {
  return createStorageRouter(
    createMediaStorageService({
      db: deps.db,
      logger: deps.logger,
      media: createMediaStorage(deps.mediaDir),
    }),
  );
}

/** Sistem → Pustaka Ilustrasi: pictures drawn by the AI Illustrator. */
export function createIllustrationModuleRouter(
  deps: Pick<PmDeps, 'db' | 'logger' | 'config'> & { slot: AiSlot },
): Router {
  return createIllustrationRouter(
    createIllustrationService({
      db: deps.db,
      ai: createAi(deps),
      slot: deps.slot,
      logger: deps.logger,
    }),
  );
}

/** Public cover images of campaign Reels (fetched by Instagram; no session). */
export function createSmCoverRouter(deps: { db: Database; video: VideoConfig }): Router {
  return createCoverRouter({
    db: deps.db,
    media: createMediaStorage(deps.video.mediaDir),
    secret: deps.video.coverSecret,
  });
}

/** Social campaign runner. Started by server.ts with the PM HQ worker. */
export function createCampaignRunner(deps: {
  db: Database;
  logger: Logger;
  social: SocialMediaLookup;
  video: VideoConfig;
  wakeAi: () => void;
}): CampaignRunner {
  return createSmCampaignRunner({
    db: deps.db,
    logger: deps.logger,
    social: deps.social,
    media: createMediaStorage(deps.video.mediaDir),
    coverUrl: (renderId) => coverUrl(deps.video, renderId),
    wakeAi: deps.wakeAi,
  });
}

/** Video render worker (one render at a time). Started by server.ts when VIDEO_RENDER_ENABLED=true. */
export function createVideoRenderWorker(deps: {
  db: Database;
  logger: Logger;
  video: VideoConfig;
}): RenderWorker {
  return createRenderWorker({
    db: deps.db,
    logger: deps.logger,
    media: createMediaStorage(deps.video.mediaDir),
    config: deps.video,
  });
}

export type { PmWorker as PmHqWorker } from './pm.worker.js';
export type { RenderWorker as VideoRenderWorker } from './social/sm.render-worker.js';
