import type { DatabaseExecutor, SmAccountRow } from '@ai-preneur/database';
import type { SocialAccountUsageDto } from '@ai-preneur/shared';

import { createAccountsRepository } from '../repositories/accounts.repository.js';

const handle = (account: Pick<SmAccountRow, 'username'>) =>
  account.username ? `@${account.username}` : 'Akun ini';

/**
 * "Satu akun, satu pemakai aktif": an account is busy while an idea that uses it has a
 * running Publisher schedule (status Terjadwal) or while another feature holds it (a
 * PM HQ social campaign). Busy accounts cannot be taken by another schedule/campaign.
 */
export async function accountUsage(
  db: DatabaseExecutor,
  accountIds: readonly string[],
  except: { batchId?: string; holderRef?: string } = {},
): Promise<Map<string, SocialAccountUsageDto>> {
  const repo = createAccountsRepository(db);
  const [links, holds] = await Promise.all([repo.ideasOf(accountIds), repo.holdsOf(accountIds)]);
  const usage = new Map<string, SocialAccountUsageDto>();
  for (const id of accountIds) {
    const ideas = links.filter((link) => link.accountId === id).map((link) => link.batch);
    const running = ideas.find(
      (batch) =>
        batch.status === 'scheduled' && batch.archivedAt === null && batch.id !== except.batchId,
    );
    const hold = holds.find(
      (entry) => entry.accountId === id && entry.holderRef !== except.holderRef,
    );
    usage.set(id, {
      ideas: ideas.map((batch) => ({
        id: batch.id,
        ideaNumber: batch.ideaNumber,
        title: batch.title,
        status: batch.status,
        archived: batch.archivedAt !== null,
      })),
      busyReason: running
        ? `Sedang dipakai jadwal Publisher Ide #${running.ideaNumber} "${running.title}"`
        : hold
          ? `Sedang dipakai ${hold.label}`
          : null,
    });
  }
  return usage;
}

/** The message shown when a busy account is taken: "@x sedang dipakai …". */
export function busyMessage(account: Pick<SmAccountRow, 'username'>, reason: string): string {
  return `${handle(account)}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}. Selesaikan atau batalkan dulu.`;
}
