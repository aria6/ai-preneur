import type { Database, DatabaseExecutor, SmAccountRow } from '@ai-preneur/database';
import { SM_AUDIENCE_LABELS, type SmAudienceLabel } from '@ai-preneur/shared';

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
import { createAdminRepository } from './repositories/admin.repository.js';
import {
  createCredentialsCipher,
  credentialsContext,
  parseCredentialsKey,
} from './security/credentials-cipher.js';
import { accountUsage, busyMessage } from './services/account-usage.js';
import { switchAdminOn } from './services/admin-enable.js';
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

/** What Admin Sosmed saw on an account in a period (for the campaign evaluation). */
export interface SocialAudienceData {
  /** Admin Sosmed was on for the account (at least part of the period). */
  enabled: boolean;
  comments: number;
  dms: number;
  byLabel: Record<SmAudienceLabel, number>;
  /** Not sorted by the AI yet. */
  unsorted: number;
  replied: number;
  waiting: number;
  /** Questions, complaints and leads (most important first), text only, no names. */
  samples: { kind: 'comment' | 'dm'; label: SmAudienceLabel; text: string }[];
}

const AUDIENCE_SAMPLE_LIMIT = 20;
const AUDIENCE_SAMPLE_CHARS = 280;
const SAMPLE_LABELS: readonly SmAudienceLabel[] = ['question', 'complaint', 'lead'];
const WAITING = new Set(['review', 'needs_owner', 'failed']);

const toLabel = (value: string | null): SmAudienceLabel =>
  (SM_AUDIENCE_LABELS as readonly string[]).includes(value ?? '')
    ? (value as SmAudienceLabel)
    : 'other';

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
  /**
   * Switches Admin Sosmed on for the account (Mode Otomatis stays as it is). Returns false
   * when it was already on.
   */
  enableAdminSosmed(accountId: string): Promise<boolean>;
  /** Admin Sosmed's state on the account (off when it was never switched on). */
  adminStatus(accountId: string): Promise<{
    enabled: boolean;
    autoEnabled: boolean;
    waiting: number;
    failed: number;
    lastPullError: string | null;
  }>;
  /** Comments/DMs Admin Sosmed handled for the account between `from` and `to`. */
  audience(accountId: string, from: Date, to: Date): Promise<SocialAudienceData>;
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

    async enableAdminSosmed(accountId) {
      const account = await createAccountsRepository(deps.db).findById(accountId);
      if (!account || account.platform !== 'instagram') return false;
      const { switched } = await switchAdminOn(createAdminRepository(deps.db), accountId);
      // The Admin Sosmed runner pulls it on its next round (a pull is due right away).
      if (switched) deps.logger.info('Admin Sosmed switched on for a campaign', { accountId });
      return switched;
    },

    async adminStatus(accountId) {
      const repo = createAdminRepository(deps.db);
      const [profile, counts] = await Promise.all([
        repo.findProfile(accountId),
        repo.countsByAccount([accountId]),
      ]);
      const count = counts.get(accountId);
      return {
        enabled: Boolean(profile?.enabled),
        autoEnabled: Boolean(profile?.autoEnabled),
        waiting: count?.review ?? 0,
        failed: count?.failed ?? 0,
        lastPullError: profile?.enabled ? (profile.lastPullError ?? null) : null,
      };
    },

    async audience(accountId, from, to) {
      const repo = createAdminRepository(deps.db);
      const [profile, items] = await Promise.all([
        repo.findProfile(accountId),
        repo.itemsInPeriod(accountId, from, to),
      ]);
      const byLabel = Object.fromEntries(SM_AUDIENCE_LABELS.map((label) => [label, 0])) as Record<
        SmAudienceLabel,
        number
      >;
      const samples: SocialAudienceData['samples'] = [];
      let comments = 0;
      let unsorted = 0;
      let replied = 0;
      let waiting = 0;
      for (const item of items) {
        const label = toLabel(item.label);
        if (item.label) byLabel[label] += 1;
        else unsorted += 1;
        if (item.kind === 'comment') comments += 1;
        if (item.status === 'sent') replied += 1;
        if (WAITING.has(item.status)) waiting += 1;
        const text = (item.kind === 'comment' ? item.commentText : item.messageText)?.trim();
        if (text && SAMPLE_LABELS.includes(label) && samples.length < AUDIENCE_SAMPLE_LIMIT)
          samples.push({ kind: item.kind, label, text: text.slice(0, AUDIENCE_SAMPLE_CHARS) });
      }
      return {
        enabled: Boolean(profile?.enabled) || items.length > 0,
        comments,
        dms: items.length - comments,
        byLabel,
        unsorted,
        replied,
        waiting,
        samples,
      };
    },
  };
}
