import {
  BD_EDITABLE_STAGES,
  bdSettingsSchema,
  createBdCaseRequestSchema,
  PERMISSIONS,
  pmReviseRequestSchema,
  updateBdCriteriaRequestSchema,
  updateBdStageRequestSchema,
  uuidSchema,
  type BdCaseResponse,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendSuccess } from '../../core/http.js';
import { parseInput } from '../../core/validation.js';
import { requireAuthContext, requirePermission } from '../iam/index.js';
import type { BdService } from './bd.service.js';

const params = z.object({ id: uuidSchema });
const sectionParams = params.extend({ stage: z.enum(BD_EDITABLE_STAGES) });
const listQuery = z.object({ bankIdeaId: uuidSchema.optional() });

const canView = requirePermission(PERMISSIONS.BD_MANAGER_VIEW);
const canManage = requirePermission(PERMISSIONS.BD_MANAGER_MANAGE);

/**
 * BD Manager AIgent — mounted at /api/bd.
 *
 * GET    /cases?bankIdeaId=             Cek Proyeksi list (optionally of one Bank Idea idea)
 * POST   /cases                         { bankIdeaId | title, description; ownerWay?, notes?, criteria? }
 * GET    /cases/:id                     detail (sections + computed numbers)
 * DELETE /cases/:id
 * PUT    /cases/:id/sections/:stage     { content } owner's edit (plan|market|model)
 * PUT    /cases/:id/criteria            { criteria } this case's limits
 * POST   /cases/:id/revise              { note } AI redoes the draft
 * POST   /cases/:id/recalculate         an old-format case in the current format
 * POST   /cases/:id/conclusion/refresh  AI rewrites the conclusion after numbers changed
 * POST   /cases/:id/retry               re-run a failed job
 * POST   /cases/:id/approve             owner approves the result
 * GET    /settings · PUT /settings      default limits + worker settings
 */
export function createBdRouter(deps: { service: BdService }): Router {
  const { service } = deps;
  const router = express.Router();
  const detail = async (res: express.Response, promise: Promise<BdCaseResponse>) =>
    sendSuccess<BdCaseResponse>(res, await promise);

  router.get('/cases', canView, async (req, res) => {
    const query = parseInput(listQuery, req.query);
    sendSuccess(res, {
      items: await service.list(query.bankIdeaId ? { bankIdeaId: query.bankIdeaId } : {}),
    });
  });

  router.post('/cases', canManage, async (req, res) => {
    const input = parseInput(createBdCaseRequestSchema, req.body);
    sendSuccess(res, await service.create(requireAuthContext(req), input), 201);
  });

  router.get('/cases/:id', canView, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await detail(res, service.get(id));
  });

  router.delete('/cases/:id', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await service.remove(requireAuthContext(req), id);
    sendSuccess(res, { deleted: true });
  });

  router.put('/cases/:id/sections/:stage', canManage, async (req, res) => {
    const { id, stage } = parseInput(sectionParams, req.params);
    const input = parseInput(updateBdStageRequestSchema, req.body);
    await detail(res, service.updateSection(requireAuthContext(req), id, stage, input.content));
  });

  router.put('/cases/:id/criteria', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    const input = parseInput(updateBdCriteriaRequestSchema, req.body);
    await detail(res, service.updateCriteria(requireAuthContext(req), id, input.criteria));
  });

  router.post('/cases/:id/revise', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    const input = parseInput(pmReviseRequestSchema, req.body);
    await detail(res, service.revise(requireAuthContext(req), id, input.note));
  });

  router.post('/cases/:id/recalculate', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await detail(res, service.recalculate(requireAuthContext(req), id));
  });

  router.post('/cases/:id/conclusion/refresh', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await detail(res, service.refreshConclusion(requireAuthContext(req), id));
  });

  router.post('/cases/:id/retry', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await detail(res, service.retry(requireAuthContext(req), id));
  });

  router.post('/cases/:id/approve', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await detail(res, service.approve(requireAuthContext(req), id));
  });

  router.get('/settings', canView, async (_req, res) => {
    sendSuccess(res, { settings: await service.settings() });
  });

  router.put('/settings', canManage, async (req, res) => {
    const input = parseInput(bdSettingsSchema, req.body);
    sendSuccess(res, { settings: await service.setSettings(requireAuthContext(req), input) });
  });

  return router;
}
