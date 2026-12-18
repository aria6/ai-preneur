import {
  adminItemListQuerySchema,
  approveAdminItemRequestSchema,
  PERMISSIONS,
  redraftAdminItemRequestSchema,
  setAdminEnabledRequestSchema,
  updateAdminAutoRequestSchema,
  updateAdminNotesRequestSchema,
  updateAdminSettingsRequestSchema,
  uuidSchema,
  type AdminAutoResponse,
  type AdminItemDetailResponse,
  type AdminItemDto,
  type AdminItemPageDto,
  type AdminSettings,
} from '@ai-preneur/shared';
import express, { type Router } from 'express';
import { z } from 'zod';

import { sendSuccess } from '../../../core/http.js';
import { parseInput } from '../../../core/validation.js';
import { requireAnyPermission, requireAuthContext, requirePermission } from '../../iam/index.js';
import type { AdminService } from '../services/admin.service.js';

const idParams = z.object({ id: uuidSchema });

const canView = requirePermission(PERMISSIONS.SOCIAL_ADMIN_VIEW);
const canManage = requirePermission(PERMISSIONS.SOCIAL_ADMIN_MANAGE);

/**
 * Admin Sosmed AIgent — mounted at /api/social/admin.
 *
 * GET  /settings                     admin.view | settings.manage
 * PUT  /settings                     settings.manage   (interval tarikan, jeda kirim)
 * GET  /accounts · /accounts/:id     admin.view
 * PUT  /accounts/:id/enabled         admin.manage      ({ enabled })
 * PUT  /accounts/:id/notes           admin.manage      (Catatan Akun)
 * POST /accounts/:id/notes/draft     admin.manage      (draf Catatan Akun oleh AI)
 * POST /accounts/:id/pull            admin.manage      (Tarik sekarang)
 * GET  /accounts/:id/auto            admin.view        (Mode Otomatis + statistik)
 * PUT  /accounts/:id/auto            admin.manage
 * GET  /accounts/:id/items           admin.view        (?tab&kind&page)
 * GET  /items/:id                    admin.view        (with thread / conversation)
 * POST /items/:id/approve            admin.manage      ({ text, sendNow? }: dikirim setelah jeda acak)
 * POST /items/:id/skip               admin.manage
 * POST /items/:id/redraft            admin.manage      ({ note? })
 * POST /items/:id/unapprove          admin.manage      (batal kirim)
 * POST /items/:id/send-now           admin.manage      (kirim sekarang, tanpa jeda)
 */
export function createAdminRouter(admin: AdminService): Router {
  const router = express.Router();

  router.get(
    '/settings',
    requireAnyPermission(PERMISSIONS.SOCIAL_ADMIN_VIEW, PERMISSIONS.SOCIAL_SETTINGS_MANAGE),
    async (_req, res) => {
      sendSuccess<{ settings: AdminSettings }>(res, { settings: await admin.getSettings() });
    },
  );

  router.put(
    '/settings',
    requirePermission(PERMISSIONS.SOCIAL_SETTINGS_MANAGE),
    async (req, res) => {
      const input = parseInput(updateAdminSettingsRequestSchema, req.body);
      sendSuccess<{ settings: AdminSettings }>(res, {
        settings: await admin.updateSettings(requireAuthContext(req), input),
      });
    },
  );

  router.get('/accounts', canView, async (_req, res) => {
    sendSuccess(res, { items: await admin.listAccounts() });
  });

  router.get('/accounts/:id', canView, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess(res, { account: await admin.getAccount(id) });
  });

  router.put('/accounts/:id/enabled', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    const { enabled } = parseInput(setAdminEnabledRequestSchema, req.body);
    sendSuccess(res, { account: await admin.setEnabled(requireAuthContext(req), id, enabled) });
  });

  router.put('/accounts/:id/notes', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    const { notes } = parseInput(updateAdminNotesRequestSchema, req.body);
    sendSuccess(res, { account: await admin.saveNotes(requireAuthContext(req), id, notes) });
  });

  router.post('/accounts/:id/notes/draft', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess(res, { account: await admin.draftNotes(requireAuthContext(req), id) }, 202);
  });

  router.post('/accounts/:id/pull', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess(res, { account: await admin.pullNow(id) }, 202);
  });

  router.get('/accounts/:id/auto', canView, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess<AdminAutoResponse>(res, await admin.getAuto(id));
  });

  router.put('/accounts/:id/auto', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    const input = parseInput(updateAdminAutoRequestSchema, req.body);
    sendSuccess<AdminAutoResponse>(res, await admin.updateAuto(requireAuthContext(req), id, input));
  });

  router.get('/accounts/:id/items', canView, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    const query = parseInput(adminItemListQuerySchema, req.query);
    sendSuccess<AdminItemPageDto>(res, await admin.listItems(id, query));
  });

  router.get('/items/:id', canView, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess<AdminItemDetailResponse>(res, await admin.getItem(id));
  });

  router.post('/items/:id/approve', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    const input = parseInput(approveAdminItemRequestSchema, req.body);
    sendSuccess<{ item: AdminItemDto }>(res, {
      item: await admin.approve(requireAuthContext(req), id, input),
    });
  });

  router.post('/items/:id/skip', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess<{ item: AdminItemDto }>(res, {
      item: await admin.skip(requireAuthContext(req), id),
    });
  });

  router.post('/items/:id/redraft', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    const input = parseInput(redraftAdminItemRequestSchema, req.body ?? {});
    sendSuccess<{ item: AdminItemDto }>(res, {
      item: await admin.redraft(requireAuthContext(req), id, input),
    });
  });

  router.post('/items/:id/send-now', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess<{ item: AdminItemDto }>(res, {
      item: await admin.sendNow(requireAuthContext(req), id),
    });
  });

  router.post('/items/:id/unapprove', canManage, async (req, res) => {
    const { id } = parseInput(idParams, req.params);
    sendSuccess<{ item: AdminItemDto }>(res, {
      item: await admin.unapprove(requireAuthContext(req), id),
    });
  });

  return router;
}
