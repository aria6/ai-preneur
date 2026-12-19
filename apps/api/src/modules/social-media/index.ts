/**
 * Public API of the Social Media AIgency module.
 *
 * Today: Publisher AIgent (content queue from Google Drive, scheduling, accounts),
 * Performance AIgent (live account/post insights of each idea's accounts), Analysis
 * Engine — Data Collection AIgent (comments and DMs collected into the database) — and
 * Admin Sosmed AIgent (AI-drafted, owner-approved replies to comments and DMs) and the
 * settings. Later: Audience Insight Analysis AIgent.
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Database } from '@ai-preneur/database';
import type { Router } from 'express';

import type { AiSlot } from '../../core/ai/ai-slot.js';
import { createClaudeCliRunner } from '../../core/ai/claude-cli.runner.js';
import type { Logger } from '../../core/logger.js';
import { createAdminAi } from './ai/admin-ai.js';
import { createGoogleDriveClient } from './integrations/google-drive.client.js';
import { createInstagramPublisher } from './publishers/instagram.publisher.js';
import { createPublisherWorker, type PublisherWorker } from './publishers/publisher.worker.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createSocialRouter } from './routes/social.routes.js';
import { createCredentialsCipher, parseCredentialsKey } from './security/credentials-cipher.js';
import { createAdminRunner, type AdminRunner } from './services/admin.runner.js';
import { createAdminService } from './services/admin.service.js';
import { createBatchesService } from './services/batches.service.js';
import { createAccountsService, type CampaignsForAccounts } from './services/accounts.service.js';
import { createCollectionService } from './services/collection.service.js';
import { createItemsService } from './services/items.service.js';
import { createPerformanceService } from './services/performance.service.js';
import { createSettingsService } from './services/settings.service.js';

/** Settings the module needs, supplied by the composition root from AppConfig.social. */
export interface SocialMediaConfig {
  googleApiKey: string | null;
  credentialsKey: string | null;
  publisherIntervalMs: number;
}

interface SocialMediaDeps {
  db: Database;
  logger: Logger;
  config: SocialMediaConfig;
}

export function createSocialMediaRouter(
  deps: SocialMediaDeps & {
    /** The running upload worker (for "Unggah sekarang"), or null when disabled. */
    publisher: Pick<PublisherWorker, 'wake'> | null;
    /** The running Admin Sosmed runner, or null when SOCIAL_ADMIN_ENABLED=false. */
    adminRunner: Pick<AdminRunner, 'wake' | 'pullNow' | 'isPulling'> | null;
    /** Campaigns per account (Project Manager HQ), shown in Akun Sosial Media. */
    campaignsFor?: CampaignsForAccounts;
  },
): Router {
  const drive = createGoogleDriveClient(deps.config.googleApiKey);
  const cipher = createCredentialsCipher(
    parseCredentialsKey(deps.config.credentialsKey ?? undefined),
  );
  const services = { db: deps.db, logger: deps.logger };

  const router = createSocialRouter({
    batches: createBatchesService({ ...services, drive }),
    items: createItemsService({ ...services, drive, publisher: deps.publisher }),
    accounts: createAccountsService({ ...services, cipher, campaignsFor: deps.campaignsFor }),
    settings: createSettingsService(services),
    performance: createPerformanceService({ ...services, cipher }),
    collection: createCollectionService({ ...services, cipher }),
  });
  router.use(
    '/admin',
    createAdminRouter(createAdminService({ ...services, cipher, runner: deps.adminRunner })),
  );
  return router;
}

/**
 * Admin Sosmed AIgent in the background: automatic pulls, AI reply drafts (Claude CLI,
 * shared AI slot) and sending approved replies. Started by server.ts unless
 * SOCIAL_ADMIN_ENABLED=false.
 */
export function createSocialAdminRunner(
  deps: SocialMediaDeps & {
    slot: AiSlot;
    claudeBin: string;
    claudeModel: string | null;
    /** Campaign/project context of an account (Project Manager HQ), or null. */
    contextFor: (accountId: string) => Promise<string | null>;
  },
): AdminRunner {
  const runner = createClaudeCliRunner({
    bin: deps.claudeBin,
    model: deps.claudeModel,
    // Empty folder: the CLI has nothing of the app to read or change.
    workDir: join(tmpdir(), 'ai-preneur-admin-sosmed'),
    logger: deps.logger,
  });
  return createAdminRunner({
    db: deps.db,
    logger: deps.logger,
    cipher: createCredentialsCipher(parseCredentialsKey(deps.config.credentialsKey ?? undefined)),
    ai: createAdminAi({ runner, logger: deps.logger }),
    slot: deps.slot,
    intervalMs: ADMIN_INTERVAL_MS,
    contextFor: deps.contextFor,
  });
}

/** Admin Sosmed checks for due pulls, drafts and sends this often. */
const ADMIN_INTERVAL_MS = 30_000;

/** Background uploader. Started by server.ts only when SOCIAL_PUBLISHER_ENABLED=true. */
export function createSocialPublisherWorker(deps: SocialMediaDeps): PublisherWorker {
  // Videos are downloaded here for the upload and deleted right after.
  const tempDir = join(tmpdir(), 'ai-preneur-publisher');
  const drive = createGoogleDriveClient(deps.config.googleApiKey);
  return createPublisherWorker({
    db: deps.db,
    logger: deps.logger,
    cipher: createCredentialsCipher(parseCredentialsKey(deps.config.credentialsKey ?? undefined)),
    intervalMs: deps.config.publisherIntervalMs,
    publishers: [createInstagramPublisher({ drive, logger: deps.logger, tempDir })],
    tempDir,
  });
}

export type { PublisherWorker } from './publishers/publisher.worker.js';
export type { AdminRunner } from './services/admin.runner.js';
export { PublishError, type PublishHooks, type PublishResult } from './publishers/publisher.js';
export {
  AccountUnavailableError,
  createSocialMediaLookup,
  type SocialAccountOption,
  type SocialAudienceData,
  type SocialMediaLookup,
  type SocialPostSummary,
} from './lookup.js';
