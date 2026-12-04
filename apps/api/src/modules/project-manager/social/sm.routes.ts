import {
  approveSmStrategyRequestSchema,
  attachSmAccountRequestSchema,
  PERMISSIONS,
  pmReviseRequestSchema,
  smStrategyContentSchema,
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
 * GET  /projects/:projectId                      mandate detail (campaign, strategy, calendar)
 * GET  /projects/:projectId/accounts             Instagram accounts (Akun Sosial Media) + busy
 * POST /projects/:projectId/account              { accountId, startDate? } attach / change account
 * POST /projects/:projectId/start                language + start date (+ account) → AI strategy
 * POST /projects/:projectId/strategy/approve     (optional edited content) → calendar created
 * PUT  /projects/:projectId/strategy             { content } change the approved strategy (waiting for account)
 * POST /projects/:projectId/strategy/revise      { note } (in review, or after approval while waiting for account)
 * POST /projects/:projectId/strategy/retry       re-run a failed strategy job
 * POST /projects/:projectId/cancel               stop the campaign, release the account
 */
export function createSmRouter(deps: { service: SmService }): Router {
  const { service } = deps;
  const router = express.Router();

  router.get('/mandates', canView, async (_req, res) => {
    sendSuccess<SmMandateListResponse>(res, { items: await service.list() });
  });

  router.get('/projects/:projectId', canView, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.detail(projectId));
  });

  router.get('/projects/:projectId/accounts', canView, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    sendSuccess<SmAccountOptionsResponse>(res, { items: await service.accountOptions(projectId) });
  });

  router.post('/projects/:projectId/account', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const input = parseInput(attachSmAccountRequestSchema, req.body);
    await detail(res, service.attachAccount(requireAuthContext(req), projectId, input));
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

  router.put('/projects/:projectId/strategy', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const content = parseInput(smStrategyContentSchema, req.body?.content);
    await detail(res, service.editStrategy(requireAuthContext(req), projectId, content));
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
