import { execFile, spawn } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { databaseBackups, desc, type Database } from '@ai-preneur/database';
import {
  ERROR_CODES,
  type DatabaseBackupDto,
  type DatabaseBackupOverviewDto,
} from '@ai-preneur/shared';

import { AppError, conflict } from '../../core/errors.js';
import type { Logger } from '../../core/logger.js';
import type { AuthContext } from '../iam/index.js';

export interface BackupServiceDeps {
  db: Database;
  logger: Logger;
  /** postgres:// connection string of the database to dump. */
  databaseUrl: string;
  /** pg_dump binary. Defaults to `pg_dump` on PATH. */
  pgDumpBin?: string;
  /** Kill pg_dump after this long. Defaults to 15 minutes. */
  timeoutMs?: number;
}

/** A finished dump waiting to be streamed; call `cleanup()` once it has been sent. */
export interface BackupFile {
  path: string;
  fileName: string;
  sizeBytes: number;
  cleanup(): Promise<void>;
}

export interface BackupService {
  overview(): Promise<DatabaseBackupOverviewDto>;
  create(ctx: AuthContext): Promise<BackupFile>;
}

const HISTORY_LIMIT = 30;

/**
 * pg_dump connection settings as libpq environment variables, so the password never
 * appears on the command line (visible to other users via `ps`).
 */
export function pgEnvFromUrl(databaseUrl: string): NodeJS.ProcessEnv {
  const url = new URL(databaseUrl);
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    PGHOST: decodeURIComponent(url.hostname) || 'localhost',
    PGPORT: url.port || '5432',
    PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, '')),
    PGUSER: decodeURIComponent(url.username),
  };
  if (url.password) env.PGPASSWORD = decodeURIComponent(url.password);
  const sslmode = url.searchParams.get('sslmode');
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}

/** e.g. ai-preneur-2026-12-20-1129.dump (Asia/Jakarta time). */
function backupFileName(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `ai-preneur-${get('year')}-${get('month')}-${get('day')}-${get('hour')}${get('minute')}.dump`;
}

function toDto(row: typeof databaseBackups.$inferSelect): DatabaseBackupDto {
  return {
    id: row.id,
    status: row.status as DatabaseBackupDto['status'],
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    error: row.error,
    createdByName: row.createdByName,
    createdByEmail: row.createdByEmail,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

export function createBackupService({
  db,
  logger,
  databaseUrl,
  pgDumpBin = 'pg_dump',
  timeoutMs = 15 * 60_000,
}: BackupServiceDeps): BackupService {
  let running = false;

  const pgDumpVersion = () =>
    new Promise<string | null>((resolve) => {
      execFile(pgDumpBin, ['--version'], { timeout: 5_000 }, (error, stdout) =>
        resolve(error ? null : stdout.trim()),
      );
    });

  const runPgDump = (outFile: string) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(
        pgDumpBin,
        ['--format=custom', '--compress=6', '--no-password', `--file=${outFile}`],
        { env: pgEnvFromUrl(databaseUrl), stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 4_000) stderr += chunk.toString();
      });
      const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
      child.on('error', (error) => {
        clearTimeout(timer);
        reject(
          (error as NodeJS.ErrnoException).code === 'ENOENT'
            ? new Error('pg_dump tidak ditemukan di server. Pasang paket postgresql-client.')
            : error,
        );
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else if (signal) reject(new Error(`pg_dump dihentikan (${signal}), kemungkinan timeout.`));
        else reject(new Error(stderr.trim() || `pg_dump gagal (kode ${code}).`));
      });
    });

  return {
    async overview() {
      const [version, rows] = await Promise.all([
        pgDumpVersion(),
        db
          .select()
          .from(databaseBackups)
          .orderBy(desc(databaseBackups.startedAt))
          .limit(HISTORY_LIMIT),
      ]);
      return { pgDumpVersion: version, running, items: rows.map(toDto) };
    },

    async create(ctx) {
      if (running) throw conflict('Backup lain sedang berjalan. Tunggu sampai selesai.');
      running = true;

      const startedAt = new Date();
      const fileName = backupFileName(startedAt);
      // The history row is written after pg_dump so the dump never contains a half-done row.
      const record = (values: {
        status: 'success' | 'failed';
        sizeBytes?: number;
        error?: string;
      }) =>
        db
          .insert(databaseBackups)
          .values({
            ...values,
            fileName,
            createdById: ctx.user.id,
            createdByName: ctx.user.name,
            createdByEmail: ctx.user.email,
            startedAt,
            finishedAt: new Date(),
          })
          .returning({ id: databaseBackups.id });

      const dir = await mkdtemp(join(tmpdir(), 'ai-preneur-backup-')).catch((error: unknown) => {
        running = false;
        throw error;
      });
      const cleanupDir = () => rm(dir, { recursive: true, force: true });
      const path = join(dir, fileName);

      try {
        await runPgDump(path);
        const { size } = await stat(path);
        const [log] = await record({ status: 'success', sizeBytes: size });
        logger.info('Database backup created', {
          backupId: log?.id,
          sizeBytes: size,
          by: ctx.user.id,
        });
        return {
          path,
          fileName,
          sizeBytes: size,
          cleanup: async () => {
            running = false;
            await cleanupDir();
          },
        };
      } catch (error) {
        running = false;
        await cleanupDir();
        const message = error instanceof Error ? error.message : String(error);
        await record({ status: 'failed', error: message.slice(0, 2_000) }).catch(() => []);
        logger.error('Database backup failed', { error });
        throw new AppError({
          statusCode: 500,
          code: ERROR_CODES.INTERNAL_ERROR,
          message: `Backup gagal: ${message}`,
        });
      }
    },
  };
}
