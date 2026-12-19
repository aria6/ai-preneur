import type { DatabaseClient } from '@ai-preneur/database';

import type { AppConfig } from '../config/env.js';
import type { AiSlot } from './ai/ai-slot.js';
import type { Logger } from './logger.js';

/**
 * Everything the HTTP application needs, created once in server.ts
 * (the composition root) and passed down explicitly — no hidden singletons.
 * Module routers receive only the subset they actually use.
 */
export interface AppDependencies {
  config: AppConfig;
  logger: Logger;
  database: DatabaseClient;
  /**
   * Scheduled-upload worker of the Social Media AIgency (only `wake` is needed by
   * the HTTP side); null when SOCIAL_PUBLISHER_ENABLED=false.
   */
  socialPublisher: { wake(): void } | null;
  /** Admin Sosmed runner (pulls, AI drafts, sending); null when SOCIAL_ADMIN_ENABLED=false. */
  socialAdmin: {
    wake(): void;
    pullNow(accountId: string): void;
    isPulling(accountId: string): boolean;
  } | null;
  /** Bank Idea research worker; null when BANK_IDEA_WORKER_ENABLED=false. */
  bankIdeaWorker: { wake(): void; cancel(runId: string): boolean } | null;
  /** BD Manager AIgent Cek Proyeksi worker; null when BD_WORKER_ENABLED=false. */
  bdWorker: { wake(): void; cancel(caseId: string): boolean } | null;
  /** The platform's single AI slot (shared by every AI worker and interactive AI request). */
  aiSlot: AiSlot;
  /** Project Manager HQ AI worker; null when PM_HQ_WORKER_ENABLED=false. */
  pmHqWorker: { wake(): void; cancel(jobId: string): boolean } | null;
  /** Video render worker (Social Media Manager), or null when VIDEO_RENDER_ENABLED=false. */
  videoRenderWorker: { wake(): void; refreshCover(renderId: string): Promise<void> } | null;
  /** Social campaign runner (posting, deadlines), or null without the PM HQ worker. */
  campaignRunner: { wake(): void } | null;
}
