import {
  approvePmCharterRequestSchema,
  approvePmDelegationRequestSchema,
  createPmProjectRequestSchema,
  PERMISSIONS,
  pmDecisionListQuerySchema,
  pmProjectListQuerySchema,
  pmReviseRequestSchema,
  startPmDraftRequestSchema,
  updatePmOwnerTaskRequestSchema,
  uuidSchema,
  type PmDecisionCountResponse,
  type PmDecisionListResponse,
  type PmDraftResponse,
  type PmIdeaLinksResponse,
  type PmProjectDetailResponse,
  type PmProjectListResponse,
  type PmProjectResponse,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendNoContent, sendSuccess } from '../../core/http.js';
import { parseInput } from '../../core/validation.js';
import { requireAuthContext, requirePermission } from '../iam/index.js';
import type { PmService } from './pm.service.js';
import { createBdRouter } from './bd/bd.routes.js';
import type { BdService } from './bd/bd.service.js';
import { createSmRouter } from './social/sm.routes.js';
import type { SmService } from './social/sm.service.js';

const projectParams = z.object({ id: uuidSchema });
const taskParams = z.object({ id: uuidSchema, taskId: uuidSchema });

const canView = requirePermission(PERMISSIONS.PM_HQ_VIEW);
const canManage = requirePermission(PERMISSIONS.PM_HQ_MANAGE);

/**
 * Project Manager HQ — mounted at /api/pm-hq. Reads need pm_hq.view; every change
 * (most of them queue AI work) needs pm_hq.manage.
 *
 * GET    /projects?filter=&bankIdeaId=          list
 * GET    /projects/idea-links                   projects per Bank Idea (Bank Idea list badge)
 * POST   /projects                              create (+ queues the charter)
 * GET    /projects/:id                          detail
 * POST   /projects/:id/retry                    re-run a failed charter/delegation/report step
 * POST   /projects/:id/cancel · archive · unarchive
 * DELETE /projects/:id                          delete permanently (closed projects)
 * POST   /projects/:id/charter/approve|revise
 * POST   /projects/:id/delegation/approve|revise (approve = mandates sent, tasks start)
 * POST   /projects/:id/tasks/:taskId/approve|revise|retry|cancel
 * PATCH  /projects/:id/tasks/:taskId            owner task: status + note
 * POST   /projects/:id/report                   start the final report
 * POST   /projects/:id/report/approve|revise|cancel
 * GET    /decisions?status=open|resolved        Inbox Keputusan
 * GET    /decisions/count
 * POST   /drafts                                command → title/goal/objective (queued for the AI slot)
 * GET    /drafts/:draftId · DELETE /drafts/:draftId
 * /social/…                                     Social Media Manager AIgent (social/sm.routes.ts)
 * /bd/…                                         BD Manager AIgent (bd/bd.routes.ts)
 */
export function createPmRouter(deps: {
  service: PmService;
  social: SmService;
  bd: BdService;
}): Router {
  const { service } = deps;
  const router = express.Router();

  // Social Media Manager AIgent (department of PM HQ).
  router.use('/social', createSmRouter({ service: deps.social }));
  router.use('/bd', createBdRouter({ service: deps.bd }));

  const project = async (
    res: express.Response,
    promise: Promise<PmProjectResponse['project']>,
    status = 200,
  ) => sendSuccess<PmProjectResponse>(res, { project: await promise }, status);

  router.get('/projects', canView, async (req, res) => {
    const { filter, bankIdeaId } = parseInput(pmProjectListQuerySchema, req.query);
    sendSuccess<PmProjectListResponse>(res, { items: await service.list(filter, bankIdeaId) });
  });

  router.get('/projects/idea-links', canView, async (_req, res) => {
    sendSuccess<PmIdeaLinksResponse>(res, await service.ideaLinks());
  });

  router.post('/projects', canManage, async (req, res) => {
    const input = parseInput(createPmProjectRequestSchema, req.body);
    await project(res, service.create(requireAuthContext(req), input), 201);
  });

  router.get('/projects/:id', canView, async (req, res) => {
    const { id } = parseInput(projectParams, req.params);
    sendSuccess<PmProjectDetailResponse>(res, await service.detail(id));
  });

  const simple = (
    path: string,
    action: (
      auth: ReturnType<typeof requireAuthContext>,
      id: string,
    ) => Promise<PmProjectResponse['project']>,
  ) =>
    router.post(`/projects/:id${path}`, canManage, async (req, res) => {
      const { id } = parseInput(projectParams, req.params);
      await project(res, action(requireAuthContext(req), id));
    });

  simple('/retry', service.retry);
  simple('/cancel', service.cancel);
  simple('/archive', (auth, id) => service.setArchived(auth, id, true));
  simple('/unarchive', (auth, id) => service.setArchived(auth, id, false));
  simple('/report', service.startReport);
  simple('/report/approve', service.approveReport);
  simple('/report/cancel', service.cancelReport);

  router.delete('/projects/:id', canManage, async (req, res) => {
    const { id } = parseInput(projectParams, req.params);
    await service.delete(requireAuthContext(req), id);
    sendNoContent(res);
  });

  router.post('/projects/:id/charter/approve', canManage, async (req, res) => {
    const { id } = parseInput(projectParams, req.params);
    const { content } = parseInput(approvePmCharterRequestSchema, req.body ?? {});
    await project(res, service.approveCharter(requireAuthContext(req), id, content));
  });

  router.post('/projects/:id/delegation/approve', canManage, async (req, res) => {
    const { id } = parseInput(projectParams, req.params);
    const { content } = parseInput(approvePmDelegationRequestSchema, req.body ?? {});
    await project(res, service.approveDelegation(requireAuthContext(req), id, content));
  });

  const revise = (
    path: string,
    action: (
      auth: ReturnType<typeof requireAuthContext>,
      id: string,
      note: string,
    ) => Promise<PmProjectResponse['project']>,
  ) =>
    router.post(`/projects/:id${path}`, canManage, async (req, res) => {
      const { id } = parseInput(projectParams, req.params);
      const { note } = parseInput(pmReviseRequestSchema, req.body);
      await project(res, action(requireAuthContext(req), id, note));
    });

  revise('/charter/revise', service.reviseCharter);
  revise('/delegation/revise', service.reviseDelegation);
  revise('/report/revise', service.reviseReport);

  router.post('/projects/:id/tasks/:taskId/approve', canManage, async (req, res) => {
    const { id, taskId } = parseInput(taskParams, req.params);
    await project(res, service.approveTask(requireAuthContext(req), id, taskId));
  });

  router.post('/projects/:id/tasks/:taskId/revise', canManage, async (req, res) => {
    const { id, taskId } = parseInput(taskParams, req.params);
    const { note } = parseInput(pmReviseRequestSchema, req.body);
    await project(res, service.reviseTask(requireAuthContext(req), id, taskId, note));
  });

  router.post('/projects/:id/tasks/:taskId/retry', canManage, async (req, res) => {
    const { id, taskId } = parseInput(taskParams, req.params);
    await project(res, service.retryTask(requireAuthContext(req), id, taskId));
  });

  router.post('/projects/:id/tasks/:taskId/cancel', canManage, async (req, res) => {
    const { id, taskId } = parseInput(taskParams, req.params);
    await project(res, service.cancelTask(requireAuthContext(req), id, taskId));
  });

  router.patch('/projects/:id/tasks/:taskId', canManage, async (req, res) => {
    const { id, taskId } = parseInput(taskParams, req.params);
    const input = parseInput(updatePmOwnerTaskRequestSchema, req.body);
    await project(res, service.updateOwnerTask(requireAuthContext(req), id, taskId, input));
  });

  const draftParams = z.object({ draftId: uuidSchema });

  router.post('/drafts', canManage, async (req, res) => {
    const { command, bankIdeaId } = parseInput(startPmDraftRequestSchema, req.body);
    sendSuccess<PmDraftResponse>(
      res,
      { draft: await service.startDraft(requireAuthContext(req), command, bankIdeaId) },
      202,
    );
  });

  router.get('/drafts/:draftId', canManage, (req, res) => {
    const { draftId } = parseInput(draftParams, req.params);
    sendSuccess<PmDraftResponse>(res, {
      draft: service.getDraft(requireAuthContext(req), draftId),
    });
  });

  router.delete('/drafts/:draftId', canManage, (req, res) => {
    const { draftId } = parseInput(draftParams, req.params);
    service.cancelDraft(requireAuthContext(req), draftId);
    sendNoContent(res);
  });

  router.get('/decisions', canView, async (req, res) => {
    const { status } = parseInput(pmDecisionListQuerySchema, req.query);
    sendSuccess<PmDecisionListResponse>(res, { items: await service.decisions(status) });
  });

  router.get('/decisions/count', canView, async (_req, res) => {
    sendSuccess<PmDecisionCountResponse>(res, await service.decisionCount());
  });

  return router;
}
