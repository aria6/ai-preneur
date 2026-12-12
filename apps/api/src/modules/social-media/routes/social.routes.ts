import {
  autoScheduleRequestSchema,
  connectInstagramRequestSchema,
  lookupInstagramAccountsRequestSchema,
  createBatchRequestSchema,
  createItemRequestSchema,
  PERMISSIONS,
  reorderItemsRequestSchema,
  resumeItemRequestSchema,
  publishNowRequestSchema,
  socialPlatformSchema,
  updateBatchRequestSchema,
  updateItemRequestSchema,
  updateSocialSettingsRequestSchema,
  uuidSchema,
  type BatchListResponse,
  type BatchResponse,
  type InstagramAccountsResponse,
  type InstagramMediaPageDto,
  type InstagramOverviewResponse,
  ideaListQuerySchema,
  instagramMediaQuerySchema,
  instagramOverviewQuerySchema,
  linkBatchAccountRequestSchema,
  type SocialAccountListResponse,
  type SocialAccountResponse,
  type ScanResponse,
  commentListQuerySchema,
  conversationListQuerySchema,
  type AnalysisAccountListResponse,
  type AnalysisAccountResponse,
  type CollectedCommentPageDto,
  type CollectedPostListResponse,
  type CollectionRunListResponse,
  type CollectionStatusResponse,
  type DmConversationDetailResponse,
  type DmConversationPageDto,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendNoContent, sendSuccess } from '../../../core/http.js';
import { parseInput } from '../../../core/validation.js';
import { requireAnyPermission, requireAuthContext, requirePermission } from '../../iam/index.js';
import type { AccountsService } from '../services/accounts.service.js';
import type { BatchesService } from '../services/batches.service.js';
import type { CollectionService } from '../services/collection.service.js';
import type { ItemsService } from '../services/items.service.js';
import type { PerformanceService } from '../services/performance.service.js';
import type { SettingsService } from '../services/settings.service.js';

const batchParams = z.object({ id: uuidSchema });
const itemParams = z.object({ id: uuidSchema, itemId: uuidSchema });
const accountParams = z.object({ id: uuidSchema, platform: socialPlatformSchema });
const conversationParams = z.object({ id: uuidSchema, conversationId: uuidSchema });

const canView = requirePermission(PERMISSIONS.SOCIAL_PUBLISHER_VIEW);
const canManage = requirePermission(PERMISSIONS.SOCIAL_PUBLISHER_MANAGE);
const canViewPerformance = requirePermission(PERMISSIONS.SOCIAL_PERFORMANCE_VIEW);
const canViewAnalysis = requirePermission(PERMISSIONS.SOCIAL_ANALYSIS_VIEW);
const canCollect = requirePermission(PERMISSIONS.SOCIAL_ANALYSIS_COLLECT);
// Akun Sosial Media serves Publisher, Performance, Data Collection and Social Media Manager campaigns.
const canViewAccounts = requireAnyPermission(
  PERMISSIONS.SOCIAL_PUBLISHER_VIEW,
  PERMISSIONS.SOCIAL_PERFORMANCE_VIEW,
  PERMISSIONS.SOCIAL_ANALYSIS_VIEW,
  PERMISSIONS.SOCIAL_MANAGER_VIEW,
);
const canManageAccounts = requireAnyPermission(
  PERMISSIONS.SOCIAL_PUBLISHER_MANAGE,
  PERMISSIONS.SOCIAL_MANAGER_MANAGE,
);

/**
 * Social Media AIgency — mounted at /api/social.
 *
 * GET    /settings                                   publisher.view | settings.manage
 * PUT    /settings                                   settings.manage
 * GET    /batches?filter=active|archived             publisher.view
 * POST   /batches                                    publisher.manage
 * GET    /batches/:id                                publisher.view
 * PATCH  /batches/:id                                publisher.manage
 * DELETE /batches/:id                                publisher.manage
 * POST   /batches/:id/scan                           publisher.manage  (Generate antrean konten)
 * POST   /batches/:id/auto-schedule                  publisher.manage  (Jadwalkan semua)
 * PUT    /batches/:id/order                          publisher.manage  (drag & drop)
 * POST   /batches/:id/confirm                        publisher.manage
 * POST   /batches/:id/cancel                         publisher.manage  (Batalkan jadwal)
 * POST   /batches/:id/archive · /unarchive           publisher.manage  (Draft/Selesai only)
 * POST   /batches/:id/items                          publisher.manage
 * PATCH  /batches/:id/items/:itemId                  publisher.manage
 * DELETE /batches/:id/items/:itemId                  publisher.manage
 * POST   /batches/:id/items/:itemId/pause            publisher.manage  (Tunda)
 * POST   /batches/:id/items/:itemId/resume           publisher.manage
 * POST   /batches/:id/items/:itemId/publish-now      publisher.manage  (Unggah sekarang)
 * PUT    /batches/:id/accounts/:platform           publisher.manage  ({ accountId }: akun ide)
 * DELETE /batches/:id/accounts/:platform           publisher.manage
 *
 * Akun Sosial Media (registry used by Publisher, Performance, Data Collection, PM HQ):
 * GET    /accounts · /accounts/:id                 publisher|performance|analysis.view, social.manager.view
 * POST   /accounts/instagram/lookup                publisher.manage | social.manager.manage (Tes token)
 * POST   /accounts/instagram                       publisher.manage | social.manager.manage (tambah / token baru)
 * DELETE /accounts/:id                             publisher.manage | social.manager.manage (akun tak terpakai)
 *
 * Performance AIgent (per account, read live from the platform, nothing stored):
 * GET    /performance/accounts/:id/instagram/overview   performance.view  (?days=7|14|30&refresh)
 * GET    /performance/accounts/:id/instagram/media      performance.view  (?after=cursor&refresh)
 *
 * Analysis Engine — Data Collection AIgent (per account; comments and DMs stored):
 * GET    /analysis/accounts                                                analysis.view
 * GET    /analysis/accounts/:id                                            analysis.view
 * GET    /analysis/accounts/:id/instagram/status                           analysis.view   (polled while running)
 * POST   /analysis/accounts/:id/instagram/collect                          analysis.collect (Ambil data / Perbarui data)
 * GET    /analysis/accounts/:id/instagram/runs                             analysis.view   (Riwayat)
 * GET    /analysis/accounts/:id/instagram/posts                            analysis.view
 * GET    /analysis/accounts/:id/instagram/comments                         analysis.view   (?page&q&postId&author)
 * GET    /analysis/accounts/:id/instagram/conversations                    analysis.view   (?page&q)
 * GET    /analysis/accounts/:id/instagram/conversations/:conversationId    analysis.view
 */
export function createSocialRouter(deps: {
  batches: BatchesService;
  items: ItemsService;
  accounts: AccountsService;
  settings: SettingsService;
  performance: PerformanceService;
  collection: CollectionService;
}): Router {
  const { batches, items, accounts, settings, performance, collection } = deps;
  const router = express.Router();

  // ---- Settings ----
  router.get(
    '/settings',
    requireAnyPermission(PERMISSIONS.SOCIAL_PUBLISHER_VIEW, PERMISSIONS.SOCIAL_SETTINGS_MANAGE),
    async (_req, res) => {
      sendSuccess(res, { settings: await settings.get() });
    },
  );

  router.put(
    '/settings',
    requirePermission(PERMISSIONS.SOCIAL_SETTINGS_MANAGE),
    async (req, res) => {
      const input = parseInput(updateSocialSettingsRequestSchema, req.body);
      sendSuccess(res, { settings: await settings.update(requireAuthContext(req), input) });
    },
  );

  // ---- Batches ----
  router.get('/batches', canView, async (req, res) => {
    const { filter } = parseInput(ideaListQuerySchema, req.query);
    sendSuccess<BatchListResponse>(res, { items: await batches.list(filter) });
  });

  router.post('/batches', canManage, async (req, res) => {
    const input = parseInput(createBatchRequestSchema, req.body);
    sendSuccess<BatchResponse>(
      res,
      { batch: await batches.create(requireAuthContext(req), input) },
      201,
    );
  });

  router.get('/batches/:id', canView, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<BatchResponse>(res, { batch: await batches.get(id) });
  });

  router.patch('/batches/:id', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    const input = parseInput(updateBatchRequestSchema, req.body);
    sendSuccess<BatchResponse>(res, {
      batch: await batches.update(requireAuthContext(req), id, input),
    });
  });

  router.delete('/batches/:id', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    await batches.delete(requireAuthContext(req), id);
    sendNoContent(res);
  });

  router.post('/batches/:id/scan', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<ScanResponse>(res, await batches.scan(requireAuthContext(req), id));
  });

  router.post('/batches/:id/auto-schedule', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    const input = parseInput(autoScheduleRequestSchema, req.body);
    sendSuccess<BatchResponse>(res, {
      batch: await batches.autoSchedule(requireAuthContext(req), id, input),
    });
  });

  router.put('/batches/:id/order', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    const input = parseInput(reorderItemsRequestSchema, req.body);
    sendSuccess<BatchResponse>(res, {
      batch: await batches.reorder(requireAuthContext(req), id, input),
    });
  });

  router.post('/batches/:id/confirm', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<BatchResponse>(res, { batch: await batches.confirm(requireAuthContext(req), id) });
  });

  router.post('/batches/:id/cancel', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<BatchResponse>(res, {
      batch: await batches.cancelSchedule(requireAuthContext(req), id),
    });
  });

  router.post('/batches/:id/archive', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<BatchResponse>(res, {
      batch: await batches.archive(requireAuthContext(req), id),
    });
  });

  router.post('/batches/:id/unarchive', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<BatchResponse>(res, {
      batch: await batches.unarchive(requireAuthContext(req), id),
    });
  });

  // ---- Queue rows ----
  router.post('/batches/:id/items', canManage, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    const input = parseInput(createItemRequestSchema, req.body);
    sendSuccess<BatchResponse>(
      res,
      { batch: await items.create(requireAuthContext(req), id, input) },
      201,
    );
  });

  router.patch('/batches/:id/items/:itemId', canManage, async (req, res) => {
    const { id, itemId } = parseInput(itemParams, req.params);
    const input = parseInput(updateItemRequestSchema, req.body);
    sendSuccess<BatchResponse>(res, {
      batch: await items.update(requireAuthContext(req), id, itemId, input),
    });
  });

  router.delete('/batches/:id/items/:itemId', canManage, async (req, res) => {
    const { id, itemId } = parseInput(itemParams, req.params);
    sendSuccess<BatchResponse>(res, {
      batch: await items.delete(requireAuthContext(req), id, itemId),
    });
  });

  router.post('/batches/:id/items/:itemId/pause', canManage, async (req, res) => {
    const { id, itemId } = parseInput(itemParams, req.params);
    sendSuccess<BatchResponse>(res, {
      batch: await items.pause(requireAuthContext(req), id, itemId),
    });
  });

  router.post('/batches/:id/items/:itemId/resume', canManage, async (req, res) => {
    const { id, itemId } = parseInput(itemParams, req.params);
    const input = parseInput(resumeItemRequestSchema, req.body ?? {});
    sendSuccess<BatchResponse>(res, {
      batch: await items.resume(requireAuthContext(req), id, itemId, input),
    });
  });

  router.post('/batches/:id/items/:itemId/publish-now', canManage, async (req, res) => {
    const { id, itemId } = parseInput(itemParams, req.params);
    const input = parseInput(publishNowRequestSchema, req.body ?? {});
    sendSuccess<BatchResponse>(res, {
      batch: await items.publishNow(requireAuthContext(req), id, itemId, input),
    });
  });

  // ---- Publisher idea → account ----
  router.put('/batches/:id/accounts/:platform', canManage, async (req, res) => {
    const { id, platform } = parseInput(accountParams, req.params);
    const { accountId } = parseInput(linkBatchAccountRequestSchema, req.body);
    sendSuccess<BatchResponse>(res, {
      batch: await accounts.linkToBatch(requireAuthContext(req), id, platform, accountId),
    });
  });

  router.delete('/batches/:id/accounts/:platform', canManage, async (req, res) => {
    const { id, platform } = parseInput(accountParams, req.params);
    sendSuccess<BatchResponse>(res, {
      batch: await accounts.unlinkFromBatch(requireAuthContext(req), id, platform),
    });
  });

  // ---- Akun Sosial Media ----
  router.get('/accounts', canViewAccounts, async (_req, res) => {
    sendSuccess<SocialAccountListResponse>(res, { items: await accounts.list() });
  });

  router.get('/accounts/:id', canViewAccounts, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<SocialAccountResponse>(res, { account: await accounts.get(id) });
  });

  router.post('/accounts/instagram/lookup', canManageAccounts, async (req, res) => {
    const { accessToken } = parseInput(lookupInstagramAccountsRequestSchema, req.body);
    sendSuccess<InstagramAccountsResponse>(res, {
      accounts: await accounts.lookupInstagram(accessToken),
    });
  });

  router.post('/accounts/instagram', canManageAccounts, async (req, res) => {
    const input = parseInput(connectInstagramRequestSchema, req.body);
    sendSuccess<SocialAccountResponse>(res, {
      account: await accounts.connectInstagram(requireAuthContext(req), input),
    });
  });

  router.delete('/accounts/:id', canManageAccounts, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    await accounts.remove(requireAuthContext(req), id);
    sendNoContent(res);
  });

  // ---- Performance AIgent (per account) ----
  router.get(
    '/performance/accounts/:id/instagram/overview',
    canViewPerformance,
    async (req, res) => {
      const { id } = parseInput(batchParams, req.params);
      const query = parseInput(instagramOverviewQuerySchema, req.query);
      sendSuccess<InstagramOverviewResponse>(res, {
        overview: await performance.instagramOverview(id, query.days, query.refresh),
      });
    },
  );

  router.get('/performance/accounts/:id/instagram/media', canViewPerformance, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    const query = parseInput(instagramMediaQuerySchema, req.query);
    sendSuccess<InstagramMediaPageDto>(
      res,
      await performance.instagramMedia(id, query.after, query.refresh),
    );
  });

  // ---- Analysis Engine: Data Collection AIgent ----
  router.get('/analysis/accounts', canViewAnalysis, async (_req, res) => {
    sendSuccess<AnalysisAccountListResponse>(res, { items: await collection.listAccounts() });
  });

  router.get('/analysis/accounts/:id', canViewAnalysis, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<AnalysisAccountResponse>(res, { account: await collection.getAccount(id) });
  });

  router.get('/analysis/accounts/:id/instagram/status', canViewAnalysis, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<CollectionStatusResponse>(res, { status: await collection.status(id) });
  });

  router.post('/analysis/accounts/:id/instagram/collect', canCollect, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<CollectionStatusResponse>(
      res,
      { status: await collection.start(requireAuthContext(req), id) },
      202,
    );
  });

  router.get('/analysis/accounts/:id/instagram/runs', canViewAnalysis, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<CollectionRunListResponse>(res, { items: await collection.runs(id) });
  });

  router.get('/analysis/accounts/:id/instagram/posts', canViewAnalysis, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    sendSuccess<CollectedPostListResponse>(res, { items: await collection.posts(id) });
  });

  router.get('/analysis/accounts/:id/instagram/comments', canViewAnalysis, async (req, res) => {
    const { id } = parseInput(batchParams, req.params);
    const query = parseInput(commentListQuerySchema, req.query);
    sendSuccess<CollectedCommentPageDto>(res, await collection.comments(id, query));
  });

  router.get(
    '/analysis/accounts/:id/instagram/conversations',
    canViewAnalysis,
    async (req, res) => {
      const { id } = parseInput(batchParams, req.params);
      const query = parseInput(conversationListQuerySchema, req.query);
      sendSuccess<DmConversationPageDto>(res, await collection.conversations(id, query));
    },
  );

  router.get(
    '/analysis/accounts/:id/instagram/conversations/:conversationId',
    canViewAnalysis,
    async (req, res) => {
      const { id, conversationId } = parseInput(conversationParams, req.params);
      sendSuccess<DmConversationDetailResponse>(
        res,
        await collection.conversation(id, conversationId),
      );
    },
  );

  return router;
}
