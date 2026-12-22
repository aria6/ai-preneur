import { databaseBackupOverviewSchema, type DatabaseBackupOverviewDto } from '@ai-preneur/shared';

import { apiClient, postForBlob } from './api-client';

const BASE = '/system/backups';

export const getBackups = (signal?: AbortSignal): Promise<DatabaseBackupOverviewDto> =>
  apiClient.get(BASE, { schema: databaseBackupOverviewSchema, signal: signal ?? null });

/** Runs pg_dump on the server and saves the .dump file through the browser. */
export async function downloadBackup(): Promise<void> {
  const blob = await postForBlob(`${BASE}/download`, {});
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const fileName = `ai-preneur-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.dump`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
