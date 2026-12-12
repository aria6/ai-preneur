import {
  PERMISSIONS,
  updateMediaSettingsRequestSchema,
  uuidSchema,
  type MediaStorageOverviewDto,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendSuccess } from '../../../core/http.js';
import { parseInput } from '../../../core/validation.js';
import { requireAuthContext, requirePermission } from '../../iam/index.js';
import type { MediaStorageService } from './sm.storage.js';

const canManage = requirePermission(PERMISSIONS.SYSTEM_STORAGE_MANAGE);

/**
 * Sistem → Penyimpanan Aset (mounted at /api/system/storage):
 * GET  /                         disk usage of campaign videos + retention setting
 * PUT  /settings                 { retentionDays: 0 | 7 | 30 | null }
 * DELETE /campaigns/:campaignId  remove the files of a finished/cancelled campaign
 */
export function createStorageRouter(service: MediaStorageService): Router {
  const router = express.Router();

  router.get('/', canManage, async (_req, res) => {
    sendSuccess<MediaStorageOverviewDto>(res, await service.overview());
  });

  router.put('/settings', canManage, async (req, res) => {
    const { retentionDays } = parseInput(updateMediaSettingsRequestSchema, req.body);
    await service.setRetention(requireAuthContext(req), retentionDays);
    sendSuccess<MediaStorageOverviewDto>(res, await service.overview());
  });

  router.delete('/campaigns/:campaignId', canManage, async (req, res) => {
    const { campaignId } = parseInput(z.object({ campaignId: uuidSchema }), req.params);
    await service.deleteCampaignMedia(requireAuthContext(req), campaignId);
    sendSuccess<MediaStorageOverviewDto>(res, await service.overview());
  });

  return router;
}
