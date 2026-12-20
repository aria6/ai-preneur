import express, { type Router } from 'express';

import type { AppDependencies } from '../core/dependencies.js';
import { createRateLimiter } from '../middlewares/rate-limit.js';
import { createBankIdeaModuleRouter } from '../modules/bank-idea/index.js';
import { createBdModuleRouter } from '../modules/business-development/index.js';
import { createHealthRouter } from '../modules/health/index.js';
import { createIamModule } from '../modules/iam/index.js';
import {
  createCampaignContextLookup,
  createPmModuleRouter,
  createSmCoverRouter,
  createStorageModuleRouter,
} from '../modules/project-manager/index.js';
import { createSocialMediaLookup, createSocialMediaRouter } from '../modules/social-media/index.js';
import { createSystemBackupRouter } from '../modules/system/index.js';

/**
 * Root API router, mounted at API_PREFIX (`/api`) in app.ts.
 * This is the single place where modules are wired into HTTP paths.
 */
export function createApiRouter(deps: AppDependencies): Router {
  const router = express.Router();

  const iam = createIamModule({
    db: deps.database.db,
    logger: deps.logger,
    config: deps.config.auth,
  });

  router.use('/health', createHealthRouter({ database: deps.database }));
  // Reels covers for Instagram: public, guarded by a signed link (see sm.cover.ts).
  router.use(
    '/public/sm-covers',
    createSmCoverRouter({ db: deps.database.db, video: deps.config.pmHq.video }),
  );

  // Per-IP burst limit in front of the password-hashing endpoints, applied before
  // the hash runs. Complements the durable per-email/IP DB throttle.
  const authRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    message: 'Terlalu banyak percobaan. Silakan tunggu sebentar lalu coba lagi.',
  });
  router.use('/auth/login', authRateLimiter);
  router.use('/profile/password', authRateLimiter);

  // Resolves the session cookie for every route below. Access is enforced per
  // route with requireAuth / requirePermission.
  router.use(iam.authenticate);

  router.use('/auth', iam.routers.auth);
  router.use('/profile', iam.routers.profile);
  router.use('/users', iam.routers.users);
  router.use('/roles', iam.routers.roles);
  router.use(
    '/social',
    createSocialMediaRouter({
      db: deps.database.db,
      logger: deps.logger,
      config: deps.config.social,
      publisher: deps.socialPublisher,
      adminRunner: deps.socialAdmin,
      campaignsFor: (accountIds) =>
        createCampaignContextLookup({ db: deps.database.db }).campaignsFor(accountIds),
    }),
  );

  router.use(
    '/bank-ideas',
    createBankIdeaModuleRouter({
      db: deps.database.db,
      logger: deps.logger,
      config: deps.config.bankIdea,
      worker: deps.bankIdeaWorker,
    }),
  );

  router.use(
    '/bd',
    createBdModuleRouter({ db: deps.database.db, logger: deps.logger, worker: deps.bdWorker }),
  );

  router.use(
    '/pm-hq',
    createPmModuleRouter({
      db: deps.database.db,
      logger: deps.logger,
      config: {
        workerIntervalMs: deps.config.pmHq.workerIntervalMs,
        taskTimeoutMs: deps.config.pmHq.taskTimeoutMs,
        claudeBin: deps.config.bankIdea.claudeBin,
        claudeModel: deps.config.bankIdea.claudeModel,
        video: deps.config.pmHq.video,
      },
      worker: deps.pmHqWorker,
      slot: deps.aiSlot,
      renderWorker: deps.videoRenderWorker,
      campaignRunner: deps.campaignRunner,
      social: createSocialMediaLookup({
        db: deps.database.db,
        logger: deps.logger,
        credentialsKey: deps.config.social.credentialsKey,
      }),
    }),
  );

  router.use(
    '/system/storage',
    createStorageModuleRouter({
      db: deps.database.db,
      logger: deps.logger,
      mediaDir: deps.config.pmHq.video.mediaDir,
    }),
  );

  router.use(
    '/system/backups',
    createSystemBackupRouter({
      db: deps.database.db,
      logger: deps.logger,
      databaseUrl: deps.config.database.url,
    }),
  );

  // Register future modules here, guarding them with requirePermission from the iam module.

  return router;
}
