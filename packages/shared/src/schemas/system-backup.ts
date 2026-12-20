import { z } from 'zod';

/**
 * Sistem → Backup Database: manual pg_dump downloaded to the user's computer.
 * The server keeps only the history below, never the dump file.
 */

export const DATABASE_BACKUP_STATUSES = ['running', 'success', 'failed'] as const;
export type DatabaseBackupStatus = (typeof DATABASE_BACKUP_STATUSES)[number];

export const databaseBackupSchema = z.object({
  id: z.string(),
  status: z.enum(DATABASE_BACKUP_STATUSES),
  fileName: z.string(),
  sizeBytes: z.number().nullable(),
  error: z.string().nullable(),
  createdByName: z.string(),
  createdByEmail: z.string(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type DatabaseBackupDto = z.infer<typeof databaseBackupSchema>;

export const databaseBackupOverviewSchema = z.object({
  /** `pg_dump --version` on the server, or null when pg_dump is not installed. */
  pgDumpVersion: z.string().nullable(),
  /** True while a backup is being made (only one at a time). */
  running: z.boolean(),
  items: z.array(databaseBackupSchema),
});
export type DatabaseBackupOverviewDto = z.infer<typeof databaseBackupOverviewSchema>;
