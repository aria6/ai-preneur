import {
  PERMISSIONS,
  redrawSmIllustrationRequestSchema,
  updateSmIllustrationRequestSchema,
  uuidSchema,
  type SmIllustrationListResponse,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendSuccess } from '../../../core/http.js';
import { parseInput } from '../../../core/validation.js';
import { requirePermission } from '../../iam/index.js';
import type { IllustrationService } from './sm.illustrations.js';

const canManage = requirePermission(PERMISSIONS.SYSTEM_STORAGE_MANAGE);
const params = z.object({ id: uuidSchema });

/**
 * Sistem → Pustaka Ilustrasi (mounted at /api/system/illustrations):
 * GET    /             AI-drawn pictures + names of the built-in ones
 * PATCH  /:id          { name, keywords }
 * POST   /:id/redraw   { note? } draw again (background, when the AI is free)
 * DELETE /:id
 */
export function createIllustrationRouter(service: IllustrationService): Router {
  const router = express.Router();

  router.get('/', canManage, async (_req, res) => {
    sendSuccess<SmIllustrationListResponse>(res, await service.list());
  });

  router.patch('/:id', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await service.update(id, parseInput(updateSmIllustrationRequestSchema, req.body));
    sendSuccess<SmIllustrationListResponse>(res, await service.list());
  });

  router.post('/:id/redraw', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    const { note } = parseInput(redrawSmIllustrationRequestSchema, req.body ?? {});
    await service.redraw(id, note);
    sendSuccess<SmIllustrationListResponse>(res, await service.list());
  });

  router.delete('/:id', canManage, async (req, res) => {
    const { id } = parseInput(params, req.params);
    await service.remove(id);
    sendSuccess<SmIllustrationListResponse>(res, await service.list());
  });

  return router;
}
