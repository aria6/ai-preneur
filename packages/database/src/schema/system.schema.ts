/**
 * System tables (Sistem → Backup Database).
 * Owner: apps/api/src/modules/system — no other module may query these tables directly.
 *
 * Kept in a single file with no relative imports so Drizzle Kit can load it standalone.
 */
import { bigint, index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Log of manual database backups. The dump file itself is never kept on the server:
 * it is streamed to the browser and deleted, so this table is history only.
 */
export const databaseBackups = pgTable(
  'database_backups',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** 'running' | 'success' | 'failed' */
    status: varchar({ length: 20 }).notNull(),
    fileName: varchar({ length: 200 }).notNull(),
    sizeBytes: bigint({ mode: 'number' }),
    error: text(),
    /** Who pressed the button; name/email copied so the log survives a deleted user. */
    createdById: uuid(),
    createdByName: varchar({ length: 200 }).notNull(),
    createdByEmail: varchar({ length: 320 }).notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('database_backups_started_at_idx').on(t.startedAt)],
);

export type DatabaseBackupRow = typeof databaseBackups.$inferSelect;
