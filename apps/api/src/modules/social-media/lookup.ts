import type { Database, DatabaseExecutor, SmAccountRow } from '@ai-preneur/database';

import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Logger } from '../../core/logger.js';
import { createGoogleDriveClient } from './integrations/google-drive.client.js';
import { createInstagramPublisher } from './publishers/instagram.publisher.js';
import {
  PublishError,
  type PublishHooks,
  type PublishResult,
  type RecoveryContext,
  type RecoveryOutcome,
} from './publishers/publisher.js';
import { createAccountsRepository } from './repositories/accounts.repository.js';
import {
  createCredentialsCipher,
  credentialsContext,
  parseCredentialsKey,
} from './security/credentials-cipher.js';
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
  /** Instagram media ID. */
  id: string;
  permalink: string | null;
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
  /**
   * The latest posts of an Instagram account, live from Instagram (cached a few minutes
   * unless `refresh`). Throws on failure.
   */
  recentInstagramPosts(
    accountId: string,
    limit: number,
    refresh?: boolean,
  ): Promise<SocialPostSummary[]>;
  /**
   * Posts a Reel from a video file on this server to the account (same steps as the
   * Publisher: container → upload → publish). Throws PublishError (`retryable`).
   */
  publishInstagramReel(
    accountId: string,
    reel: {
      filePath: string;
      /** Public cover image URL (Instagram fetches it), or null. */
      coverUrl: string | null;
      caption: string;
      hashtags: string[];
      label: string;
    },
    hooks: PublishHooks,
  ): Promise<PublishResult>;
  /** After a crash between "publish requested" and the answer: did it get posted? */
  recoverInstagramReel(
    accountId: string,
    context: Omit<RecoveryContext, 'externalAccountId'>,
  ): Promise<RecoveryOutcome>;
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
  const cipher = createCredentialsCipher(parseCredentialsKey(deps.credentialsKey ?? undefined));
  const performance = createPerformanceService({ db: deps.db, logger: deps.logger, cipher });
  // Campaign videos are local files: the Drive client is never used for them.
  const instagram = createInstagramPublisher({
    drive: createGoogleDriveClient(null),
    logger: deps.logger,
    tempDir: join(tmpdir(), 'ai-preneur-publisher'),
  });

  async function instagramAccount(accountId: string) {
    const account = await createAccountsRepository(deps.db).findById(accountId);
    if (!account || account.platform !== 'instagram')
      throw new PublishError('Akun Instagram campaign tidak ditemukan.');
    if (account.status === 'error')
      throw new PublishError(
        `Akun @${account.username ?? '?'} bermasalah: ${account.lastError ?? 'token tidak berlaku'}. Hubungkan ulang di Akun Sosial Media.`,
        { tokenInvalid: true },
      );
    const credentials = cipher.decrypt(
      account.encryptedCredentials,
      credentialsContext(account.credentialsScope, account.platform),
    );
    return { account, credentials };
  }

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

    async recentInstagramPosts(accountId, limit, refresh = false) {
      const page = await performance.instagramMedia(accountId, undefined, refresh);
      return page.items.slice(0, limit).map((post) => ({
        id: post.id,
        permalink: post.permalink,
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

    async publishInstagramReel(accountId, reel, hooks) {
      const { account, credentials } = await instagramAccount(accountId);
      return instagram.publish(
        {
          batchId: '',
          itemId: reel.label,
          platform: 'instagram',
          title: reel.label,
          caption: reel.caption,
          hashtags: reel.hashtags,
          videoFileId: '',
          localVideoPath: reel.filePath,
          thumbnailFileId: null,
          ...(reel.coverUrl ? { coverUrl: reel.coverUrl } : {}),
          credentials,
          externalAccountId: account.externalAccountId,
        },
        hooks,
      );
    },

    async recoverInstagramReel(accountId, context) {
      const { account, credentials } = await instagramAccount(accountId);
      return instagram.recover(credentials, {
        ...context,
        externalAccountId: account.externalAccountId,
      });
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
