import type { Database, DatabaseExecutor, SmAccountRow } from '@ai-preneur/database';

import type { Logger } from '../../core/logger.js';
import { createAccountsRepository } from './repositories/accounts.repository.js';
import { createCredentialsCipher, parseCredentialsKey } from './security/credentials-cipher.js';
import { accountUsage, busyMessage } from './services/account-usage.js';
import { createPerformanceService } from './services/performance.service.js';

/** An Instagram account of Akun Sosial Media, as other modules see it. */
export interface SocialAccountOption {
  id: string;
  username: string | null;
  status: SmAccountRow['status'];
  /** Why it cannot be taken now (running Publisher schedule / held elsewhere). */
  busyReason: string | null;
}

/** One recent Instagram post with the numbers a strategist reads. */
export interface SocialPostSummary {
  caption: string;
  timestamp: string | null;
  productType: string | null;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
}

/** The account is busy (or gone): `message` can be shown to the owner as is. */
export class AccountUnavailableError extends Error {}

/** What other modules (PM HQ departments) may use of the social-media module. */
export interface SocialMediaLookup {
  /** Instagram accounts; `holderRef`'s own hold does not count as busy. */
  instagramAccounts(holderRef?: string): Promise<SocialAccountOption[]>;
  /** The latest posts of an Instagram account, live from Instagram. Throws on failure. */
  recentInstagramPosts(accountId: string, limit: number): Promise<SocialPostSummary[]>;
  /**
   * Reserves the account for `holderRef` inside the caller's transaction (one holder at a
   * time, and never while a Publisher schedule uses it). Throws AccountUnavailableError.
   */
  hold(
    tx: DatabaseExecutor,
    hold: { accountId: string; holderRef: string; label: string },
  ): Promise<SocialAccountOption>;
  release(tx: DatabaseExecutor, holderRef: string): Promise<void>;
}

const toOption = (account: SmAccountRow, busyReason: string | null): SocialAccountOption => ({
  id: account.id,
  username: account.username,
  status: account.status,
  busyReason,
});

export function createSocialMediaLookup(deps: {
  db: Database;
  logger: Logger;
  credentialsKey: string | null;
}): SocialMediaLookup {
  const performance = createPerformanceService({
    db: deps.db,
    logger: deps.logger,
    cipher: createCredentialsCipher(parseCredentialsKey(deps.credentialsKey ?? undefined)),
  });

  return {
    async instagramAccounts(holderRef) {
      const rows = (await createAccountsRepository(deps.db).listAll()).filter(
        (row) => row.platform === 'instagram',
      );
      const usage = await accountUsage(
        deps.db,
        rows.map((row) => row.id),
        holderRef ? { holderRef } : {},
      );
      return rows.map((row) => toOption(row, usage.get(row.id)?.busyReason ?? null));
    },

    async recentInstagramPosts(accountId, limit) {
      const page = await performance.instagramMedia(accountId, undefined, false);
      return page.items.slice(0, limit).map((post) => ({
        caption: post.caption,
        timestamp: post.timestamp,
        productType: post.productType,
        views: post.metrics.views,
        reach: post.metrics.reach,
        likes: post.metrics.likes,
        comments: post.metrics.comments,
        shares: post.metrics.shares,
        saved: post.metrics.saved,
      }));
    },

    async hold(tx, { accountId, holderRef, label }) {
      const repo = createAccountsRepository(tx);
      await repo.lock([accountId]);
      const account = await repo.findById(accountId);
      if (!account || account.platform !== 'instagram')
        throw new AccountUnavailableError('Akun Instagram tidak ditemukan.');
      const reason = (await accountUsage(tx, [accountId], { holderRef })).get(
        accountId,
      )?.busyReason;
      if (reason) throw new AccountUnavailableError(busyMessage(account, reason));
      await repo.releaseHold(holderRef);
      await repo.insertHold({ accountId, holderRef, label: label.slice(0, 300) });
      return toOption(account, null);
    },

    async release(tx, holderRef) {
      await createAccountsRepository(tx).releaseHold(holderRef);
    },
  };
}
