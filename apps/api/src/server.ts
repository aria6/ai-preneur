import { createDatabaseClient } from '@ai-preneur/database';

import { createApp } from './app.js';
import { loadConfig, loadEnvFile } from './config/env.js';
import { createAiSlot } from './core/ai/ai-slot.js';
import { createLogger } from './core/logger.js';
import { createBankIdeaWorker } from './modules/bank-idea/index.js';
import { createBdModuleWorker } from './modules/business-development/index.js';
import {
  createCampaignContextLookup,
  createCampaignRunner,
  createPmHqWorker,
  createVideoRenderWorker,
} from './modules/project-manager/index.js';
import {
  createSocialAdminRunner,
  createSocialMediaLookup,
  createSocialPublisherWorker,
} from './modules/social-media/index.js';

/**
 * Composition root: the only place that reads the environment, creates
 * long-lived resources and wires them together. Migrations are NOT run here —
 * apply them explicitly with `pnpm db:migrate`.
 */
loadEnvFile();
const config = loadConfig();
const logger = createLogger(config.logLevel);

const database = createDatabaseClient({
  connectionString: config.database.url,
  maxConnections: config.database.poolMax,
  onError: (error) => logger.error('Idle database client error', { error }),
});

// Scheduled uploads (Social Media AIgency). Off by default: enable with SOCIAL_PUBLISHER_ENABLED=true.
const publisherWorker = config.social.publisherEnabled
  ? createSocialPublisherWorker({ db: database.db, logger, config: config.social })
  : null;

// One Claude account and quota: Bank Idea and PM HQ AI jobs never run at the same time.
const aiSlot = createAiSlot();

// Bank Idea researches (Claude CLI, one at a time). On by default: BANK_IDEA_WORKER_ENABLED.
const bankIdeaWorker = config.bankIdea.workerEnabled
  ? createBankIdeaWorker({ db: database.db, logger, config: config.bankIdea, slot: aiSlot })
  : null;

// BD Manager AIgent Cek Proyeksi (same Claude CLI and slot). On by default: BD_WORKER_ENABLED.
const bdWorker = config.businessDevelopment.workerEnabled
  ? createBdModuleWorker({
      db: database.db,
      logger,
      config: {
        workerIntervalMs: config.businessDevelopment.workerIntervalMs,
        draftTimeoutMs: config.businessDevelopment.draftTimeoutMs,
        claudeBin: config.bankIdea.claudeBin,
        claudeModel: config.bankIdea.claudeModel,
      },
      slot: aiSlot,
    })
  : null;

// Campaign videos (Remotion), one at a time at low CPU priority: VIDEO_RENDER_ENABLED.
const videoRenderWorker = config.pmHq.video.renderEnabled
  ? createVideoRenderWorker({ db: database.db, logger, video: config.pmHq.video })
  : null;

const socialLookup = createSocialMediaLookup({
  db: database.db,
  logger,
  credentialsKey: config.social.credentialsKey,
});

// Project Manager HQ AI jobs (same Claude CLI). On by default: PM_HQ_WORKER_ENABLED.
const pmHqWorker = config.pmHq.workerEnabled
  ? createPmHqWorker({
      db: database.db,
      logger,
      config: {
        workerIntervalMs: config.pmHq.workerIntervalMs,
        taskTimeoutMs: config.pmHq.taskTimeoutMs,
        claudeBin: config.bankIdea.claudeBin,
        claudeModel: config.bankIdea.claudeModel,
        video: config.pmHq.video,
      },
      slot: aiSlot,
      social: socialLookup,
      renderWorker: videoRenderWorker,
    })
  : null;

// Social Media Manager campaigns: production, review deadlines, posting, evaluation.
// Runs with the PM HQ worker (it queues the Creator / evaluation jobs).
const campaignRunner = pmHqWorker
  ? createCampaignRunner({
      db: database.db,
      logger,
      social: socialLookup,
      video: config.pmHq.video,
      wakeAi: () => pmHqWorker.wake(),
    })
  : null;

// Admin Sosmed AIgent: pulls comments/DMs, AI reply drafts (same Claude CLI and AI slot),
// sends approved replies. On by default: SOCIAL_ADMIN_ENABLED.
const campaignContext = createCampaignContextLookup({ db: database.db });
const socialAdmin = config.social.adminEnabled
  ? createSocialAdminRunner({
      db: database.db,
      logger,
      config: config.social,
      slot: aiSlot,
      claudeBin: config.bankIdea.claudeBin,
      claudeModel: config.bankIdea.claudeModel,
      contextFor: (accountId) => campaignContext.contextFor(accountId),
    })
  : null;

const app = createApp({
  config,
  logger,
  database,
  socialPublisher: publisherWorker,
  socialAdmin,
  bankIdeaWorker,
  bdWorker,
  pmHqWorker,
  videoRenderWorker,
  campaignRunner,
  aiSlot,
});
publisherWorker?.start();
bankIdeaWorker?.start();
bdWorker?.start();
pmHqWorker?.start();
videoRenderWorker?.start();
campaignRunner?.start();
socialAdmin?.start();

const server = app.listen(config.server.port, config.server.host, (error?: Error) => {
  if (error) {
    logger.error('Failed to start HTTP server', { error });
    process.exit(1);
  }
  logger.info(`API listening on http://${config.server.host}:${config.server.port}`, {
    env: config.nodeEnv,
  });
});

let shuttingDown = false;

async function shutdown(reason: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Shutting down (${reason})`);

  const forceExit = setTimeout(() => {
    logger.error(`Graceful shutdown exceeded ${config.server.shutdownTimeoutMs} ms, forcing exit`);
    process.exit(1);
  }, config.server.shutdownTimeoutMs);
  forceExit.unref();

  try {
    // Stop accepting connections and wait for in-flight requests to finish.
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await publisherWorker?.stop();
    await bankIdeaWorker?.stop();
    await bdWorker?.stop();
    await pmHqWorker?.stop();
    await campaignRunner?.stop();
    await socialAdmin?.stop();
    await videoRenderWorker?.stop();
    await database.close();
    logger.info('Shutdown complete');
    process.exit(exitCode);
  } catch (error) {
    logger.error('Error during shutdown', { error });
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { error: reason });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error });
  void shutdown('uncaughtException', 1);
});
