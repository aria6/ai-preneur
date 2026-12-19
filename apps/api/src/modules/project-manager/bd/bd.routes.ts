import {
  approveBdStageRequestSchema,
  BD_EDITABLE_STAGES,
  bdSettingsSchema,
  PERMISSIONS,
  pmReviseRequestSchema,
  setBdCapitalVersionRequestSchema,
  updateBdStageRequestSchema,
  uuidSchema,
  type BdMandateDetailResponse,
  type BdMandateListResponse,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendSuccess } from '../../../core/http.js';
import { parseInput } from '../../../core/validation.js';
import { requireAuthContext, requirePermission } from '../../iam/index.js';
import type { BdService } from './bd.service.js';

const params = z.object({ projectId: uuidSchema });
const stageParams = params.extend({ stage: z.enum(BD_EDITABLE_STAGES) });

const canView = requirePermission(PERMISSIONS.BD_MANAGER_VIEW);
const canManage = requirePermission(PERMISSIONS.BD_MANAGER_MANAGE);

const detail = async (res: express.Response, promise: Promise<BdMandateDetailResponse>) =>
  sendSuccess<BdMandateDetailResponse>(res, await promise);

/**
 * BD Manager AIgent — mounted at /api/pm-hq/bd. A mandate is addressed by its project
 * (one business development mandate per project).
 *
 * GET  /mandates                                business development mandates + case status
 * GET  /projects/:projectId                     mandate detail (case, computed numbers)
 * POST /projects/:projectId/approve             { stage, content? } approve the stage in review
 * POST /projects/:projectId/revise              { note } AI rewrites the stage in review
 * POST /projects/:projectId/retry               re-run a failed stage
 * PUT  /projects/:projectId/stages/:stage       { content } change approved numbers (capital|pricing|projection)
 * PUT  /projects/:projectId/capital-version     { version } minimal | ideal used by the projection
 * POST /projects/:projectId/conclusion/refresh  AI rewrites the conclusion after numbers changed
 * GET  /settings · PUT /settings                Kriteria Proyeksi
 */
export function createBdRouter(deps: { service: BdService }): Router {
  const { service } = deps;
  const router = express.Router();

  router.get('/mandates', canView, async (_req, res) => {
    sendSuccess<BdMandateListResponse>(res, { items: await service.list() });
  });

  router.get('/settings', canView, async (_req, res) => {
    sendSuccess(res, { settings: await service.settings() });
  });

  router.put('/settings', canManage, async (req, res) => {
    const input = parseInput(bdSettingsSchema, req.body);
    sendSuccess(res, { settings: await service.setSettings(requireAuthContext(req), input) });
  });

  router.get('/projects/:projectId', canView, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.detail(projectId));
  });

  router.post('/projects/:projectId/approve', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const input = parseInput(approveBdStageRequestSchema, req.body);
    await detail(
      res,
      service.approve(requireAuthContext(req), projectId, input.stage, input.content),
    );
  });

  router.post('/projects/:projectId/revise', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const input = parseInput(pmReviseRequestSchema, req.body);
    await detail(res, service.revise(requireAuthContext(req), projectId, input.note));
  });

  router.post('/projects/:projectId/retry', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.retry(requireAuthContext(req), projectId));
  });

  router.put('/projects/:projectId/stages/:stage', canManage, async (req, res) => {
    const { projectId, stage } = parseInput(stageParams, req.params);
    const input = parseInput(updateBdStageRequestSchema, req.body);
    await detail(
      res,
      service.updateStage(requireAuthContext(req), projectId, stage, input.content),
    );
  });

  router.put('/projects/:projectId/capital-version', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const input = parseInput(setBdCapitalVersionRequestSchema, req.body);
    await detail(res, service.setCapitalVersion(requireAuthContext(req), projectId, input.version));
  });

  router.post('/projects/:projectId/conclusion/refresh', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.refreshConclusion(requireAuthContext(req), projectId));
  });

  return router;
}
