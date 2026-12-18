import {
  approveSmStrategyRequestSchema,
  attachSmAccountRequestSchema,
  PERMISSIONS,
  pmReviseRequestSchema,
  smApproveContentRequestSchema,
  smEditRecipeRequestSchema,
  smRescheduleContentRequestSchema,
  smReviseContentRequestSchema,
  smRewriteSceneRequestSchema,
  smSampleRequestSchema,
  smThemeRequestSchema,
  smVideoSettingsSchema,
  smStrategyContentSchema,
  smVoicePreviewRequestSchema,
  smVoiceSettingsSchema,
  type SmVoiceListResponse,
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
const contentParams = z.object({ projectId: uuidSchema, contentId: uuidSchema });
const renderParams = z.object({ renderId: uuidSchema, file: z.enum(['video', 'thumbnail']) });

const canView = requirePermission(PERMISSIONS.SOCIAL_MANAGER_VIEW);
const canManage = requirePermission(PERMISSIONS.SOCIAL_MANAGER_MANAGE);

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
 * POST /projects/:projectId/produce/retry        re-run a failed content production job
 * GET  /voices · POST /voices/preview           Edge TTS voices / "Coba dengar" (audio/mpeg)
 * PUT  /projects/:projectId/voice                { voice, rate, pitch } narration of the campaign
 * PUT  /projects/:projectId/video-settings       { theme, music } look of the campaign's videos
 * POST /projects/:projectId/themes               { direction? } 3 more themes (Desainer Tema)
 * DELETE /projects/:projectId/themes/:themeId    remove an AI theme no active campaign uses
 * POST /projects/:projectId/samples              { template, visualStyle } render a sample video (replaces the old one)
 * GET  /renders/:renderId/video|thumbnail        rendered files (Range supported)
 * POST /projects/:projectId/contents/:contentId/produce|approve|revise|rewrite-scene|reschedule|cancel, PUT …/recipe
 *                                                content review by the owner
 * POST /projects/:projectId/cancel               stop the campaign, release the account
 */
export function createSmRouter(deps: { service: SmService }): Router {
  const { service } = deps;
  const router = express.Router();

  router.get('/mandates', canView, async (_req, res) => {
    sendSuccess<SmMandateListResponse>(res, { items: await service.list() });
  });

  router.get('/voices', canView, async (_req, res) => {
    sendSuccess<SmVoiceListResponse>(res, { items: await service.voices() });
  });

  router.post('/voices/preview', canManage, async (req, res) => {
    const input = parseInput(smVoicePreviewRequestSchema, req.body);
    const audio = await service.previewVoice(input);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(audio);
  });

  router.get('/renders/:renderId/:file', canView, async (req, res) => {
    const { renderId, file } = parseInput(renderParams, req.params);
    const path = await service.renderFile(renderId, file);
    // sendFile answers Range requests, so the video can be seeked.
    res.sendFile(path, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  });

  const contentUrl = '/projects/:projectId/contents/:contentId';

  router.post(`${contentUrl}/approve`, canManage, async (req, res) => {
    const { projectId, contentId } = parseInput(contentParams, req.params);
    const edits = parseInput(smApproveContentRequestSchema, req.body ?? {});
    await detail(res, service.approveContent(requireAuthContext(req), projectId, contentId, edits));
  });

  router.put(`${contentUrl}/recipe`, canManage, async (req, res) => {
    const { projectId, contentId } = parseInput(contentParams, req.params);
    const { recipe } = parseInput(smEditRecipeRequestSchema, req.body);
    await detail(
      res,
      service.editContentRecipe(requireAuthContext(req), projectId, contentId, recipe),
    );
  });

  router.post(`${contentUrl}/produce`, canManage, async (req, res) => {
    const { projectId, contentId } = parseInput(contentParams, req.params);
    await detail(res, service.produceContentNow(requireAuthContext(req), projectId, contentId));
  });

  router.post(`${contentUrl}/revise`, canManage, async (req, res) => {
    const { projectId, contentId } = parseInput(contentParams, req.params);
    const { note } = parseInput(smReviseContentRequestSchema, req.body);
    await detail(res, service.reviseContent(requireAuthContext(req), projectId, contentId, note));
  });

  router.post(`${contentUrl}/rewrite-scene`, canManage, async (req, res) => {
    const { projectId, contentId } = parseInput(contentParams, req.params);
    const { screen, note } = parseInput(smRewriteSceneRequestSchema, req.body);
    await detail(
      res,
      service.rewriteScene(requireAuthContext(req), projectId, contentId, screen, note),
    );
  });

  router.post(`${contentUrl}/reschedule`, canManage, async (req, res) => {
    const { projectId, contentId } = parseInput(contentParams, req.params);
    const { scheduledAt } = parseInput(smRescheduleContentRequestSchema, req.body);
    await detail(
      res,
      service.rescheduleContent(
        requireAuthContext(req),
        projectId,
        contentId,
        new Date(scheduledAt),
      ),
    );
  });

  router.post(`${contentUrl}/cancel`, canManage, async (req, res) => {
    const { projectId, contentId } = parseInput(contentParams, req.params);
    await detail(res, service.cancelContent(requireAuthContext(req), projectId, contentId));
  });

  router.put('/projects/:projectId/voice', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const settings = parseInput(smVoiceSettingsSchema, req.body);
    await detail(res, service.setVoice(requireAuthContext(req), projectId, settings));
  });

  router.put('/projects/:projectId/video-settings', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const settings = parseInput(smVideoSettingsSchema, req.body);
    await detail(res, service.setVideoSettings(requireAuthContext(req), projectId, settings));
  });

  router.post('/projects/:projectId/themes', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const { direction } = parseInput(smThemeRequestSchema, req.body ?? {});
    await detail(res, service.requestThemes(requireAuthContext(req), projectId, direction));
  });

  router.delete('/projects/:projectId/themes/:themeId', canManage, async (req, res) => {
    const { projectId, themeId } = parseInput(
      z.object({ projectId: uuidSchema, themeId: uuidSchema }),
      req.params,
    );
    await detail(res, service.deleteTheme(requireAuthContext(req), projectId, themeId));
  });

  router.post('/projects/:projectId/samples', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    const { template, visualStyle } = parseInput(smSampleRequestSchema, req.body);
    await detail(
      res,
      service.requestSample(requireAuthContext(req), projectId, template, visualStyle),
    );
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

  router.post('/projects/:projectId/produce/retry', canManage, async (req, res) => {
    const { projectId } = parseInput(params, req.params);
    await detail(res, service.retryProduce(requireAuthContext(req), projectId));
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
