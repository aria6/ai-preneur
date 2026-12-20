import { PERMISSIONS, type DatabaseBackupOverviewDto } from '@ai-preneur/shared';
import express, { type Router } from 'express';

import { sendSuccess } from '../../core/http.js';
import type { Logger } from '../../core/logger.js';
import { requireAuthContext, requirePermission } from '../iam/index.js';
import { createBackupService, type BackupServiceDeps } from './backup.service.js';

const canBackup = requirePermission(PERMISSIONS.SYSTEM_BACKUP_MANAGE);

/**
 * Sistem → Backup Database (mounted at /api/system/backups):
 * GET  /          history + whether pg_dump is available
 * POST /download  runs pg_dump and answers with the .dump file (deleted from the server after)
 */
export function createSystemBackupRouter(deps: BackupServiceDeps & { logger: Logger }): Router {
  const router = express.Router();
  const service = createBackupService(deps);

  router.get('/', canBackup, async (_req, res) => {
    sendSuccess<DatabaseBackupOverviewDto>(res, await service.overview());
  });

  router.post('/download', canBackup, async (req, res) => {
    const file = await service.create(requireAuthContext(req));
    res.setHeader('Cache-Control', 'no-store');
    res.download(file.path, file.fileName, (error) => {
      if (error) deps.logger.warn('Database backup download interrupted', { error });
      void file.cleanup();
    });
  });

  return router;
}
