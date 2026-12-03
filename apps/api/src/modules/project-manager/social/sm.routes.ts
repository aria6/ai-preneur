import {
  approveSmStrategyRequestSchema,
  PERMISSIONS,
  pmReviseRequestSchema,
  startSmCampaignRequestSchema,
  uuidSchema,
  type SmAccountOptionsResponse,
  type SmMandateDetailResponse,
  type SmMandateListResponse,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendSuccess } from '../../../core/http.js';
import { parseInput } from '../../../core/validation.js';
import { requireAuthContext, requirePermission } from '../../iam/index.js';
import type { SmService } from './sm.service.js';

const params = z.object({ projectId: uuidSchema });

const canView = requirePermission(PERMISSIONS.PM_HQ_VIEW);
const canManage = requirePermission(PERMISSIONS.PM_HQ_MANAGE);

const detail = async (res: express.Response, promise: Promise<SmMandateDetailResponse>) =>
  sendSuccess<SmMandateDetailResponse>(res, await promise);

/**
 * Social Media Manager AIgent — mounted at /api/pm-hq/social. A mandate is addressed by
 * its project (one social media mandate per project).
 *
 * GET  /mandates                                 social media mandates + campaign status
 * GET  /accounts                                 Instagram accounts (Publisher ideas) + lock
 * GET  /projects/:projectId                      mandate detail (campaign, strategy, calendar)
 * POST /projects/:projectId/start                account + language + start date → AI strategy
 * POST /projects/:projectId/strategy/approve     (optional edited content) → calendar created
 * POST /projects/:projectId/strategy/revise      { note }
 * POST /projects/:projectId/strategy/retry       re-run a failed strategy job
 * POST /projects/:projectId/cancel               stop the campaign, release the account
 */
export function createSmRouter(deps: { service: SmService }): Router {
  const { service } = deps;
  const router = express.Router();

  router.get('/mandates', canView, async (_req, res) => {
    sendSuccess<SmMandateListResponse>(res, { items: await service.list() });
  });

  router.get('/accounts', canView, async (_req, res) => {
    sendSuccess<SmAccountOptionsResponse>(res, { items: await service.accountOptions() });
  });

  router.get('/projects/:projectId', canView, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.detail(projectId));
  });

  router.post('/projects/:projectId/start', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const input = parseInput(startSmCampaignRequestSchema, req.body);
    await detail(res, service.start(requireAuthContext(req), projectId, input));
  });

  router.post('/projects/:projectId/strategy/approve', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const { content } = parseInput(approveSmStrategyRequestSchema, req.body ?? {});
    await detail(res, service.approveStrategy(requireAuthContext(req), projectId, content));
  });

  router.post('/projects/:projectId/strategy/revise', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const { note } = parseInput(pmReviseRequestSchema, req.body);
    await detail(res, service.reviseStrategy(requireAuthContext(req), projectId, note));
  });

  router.post('/projects/:projectId/strategy/retry', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.retryStrategy(requireAuthContext(req), projectId));
  });

  router.post('/projects/:projectId/cancel', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.cancel(requireAuthContext(req), projectId));
  });

  return router;
}
