import { randomUUID } from 'node:crypto';

import {
  isForeignKeyViolation,
  isUniqueViolation,
  type Database,
  type SmAccountRow,
} from '@ai-preneur/database';
import type {
  SocialAccountCampaignDto,
  BatchDetailDto,
  ConnectInstagramRequest,
  InstagramAccountOption,
  SocialAccountItemDto,
  SocialPlatform,
} from '@ai-preneur/shared';

import { conflict, fieldError, notFound } from '../../../core/errors.js';
import type { Logger } from '../../../core/logger.js';
import type { AuthContext } from '../../iam/index.js';
import {
  InstagramApiError,
  listInstagramAccounts,
  type InstagramAccount,
} from '../integrations/instagram.client.js';
import { createAccountsRepository } from '../repositories/accounts.repository.js';
import { createAdminRepository } from '../repositories/admin.repository.js';
import {
  credentialsContext,
  CredentialsKeyMissingError,
  type CredentialsCipher,
} from '../security/credentials-cipher.js';
import { batchPlatforms, toAccountItemDto } from '../social.mappers.js';
import { accountUsage } from './account-usage.js';
import {
  assertDraft,
  assertNotArchived,
  credentialsKeyError,
  loadBatchDetail,
  loadWorkingSet,
  reopenIfCompleted,
} from './batch-context.js';

/**
 * The account to connect: the chosen one (it must be reachable with the token), or
 * the token's only account.
 */
function pickAccount(
  accounts: readonly InstagramAccount[],
  chosenId: string | undefined,
): InstagramAccount {
  if (chosenId) {
    const chosen = accounts.find((candidate) => candidate.userId === chosenId);
    if (!chosen) {
      throw fieldError(
        'instagramAccountId',
        'Akun Instagram ini tidak bisa diakses dengan token tersebut.',
      );
    }
    return chosen;
  }
  const [only, ...others] = accounts;
  if (!only || others.length > 0) {
    throw fieldError(
      'instagramAccountId',
      'Token ini bisa mengakses beberapa akun Instagram. Pilih salah satu akun.',
    );
  }
  return only;
}

async function accountsForToken(accessToken: string): Promise<InstagramAccount[]> {
  try {
    return await listInstagramAccounts(accessToken);
  } catch (error) {
    if (error instanceof InstagramApiError) throw fieldError('accessToken', error.message);
    throw error;
  }
}

/**
 * Akun Sosial Media: the registry of platform accounts. Tokens are encrypted at rest
 * (associated data: the account's credentials scope + platform) and never returned.
 * Ideas link to an account per platform; a busy account (running schedule / held by a
 * campaign) is refused when another schedule or campaign tries to take it.
 */
/** Campaigns (Social Media Manager, PM HQ) per account; supplied by the composition root. */
export type CampaignsForAccounts = (
  accountIds: readonly string[],
) => Promise<Map<string, SocialAccountCampaignDto[]>>;

export function createAccountsService(deps: {
  db: Database;
  cipher: CredentialsCipher;
  logger: Logger;
  campaignsFor?: CampaignsForAccounts | undefined;
}) {
  const { db, cipher, logger } = deps;
  const accounts = createAccountsRepository(db);

  async function items(rows: SmAccountRow[]): Promise<SocialAccountItemDto[]> {
    const ids = rows.map((row) => row.id);
    const [usage, profiles, campaigns] = await Promise.all([
      accountUsage(db, ids),
      createAdminRepository(db).listProfiles(ids),
      deps.campaignsFor ? deps.campaignsFor(ids) : new Map<string, SocialAccountCampaignDto[]>(),
    ]);
    return rows.map((row) =>
      toAccountItemDto(row, usage.get(row.id)!, {
        campaigns: campaigns.get(row.id) ?? [],
        adminEnabled: profiles.some((profile) => profile.accountId === row.id && profile.enabled),
      }),
    );
  }

  async function item(id: string): Promise<SocialAccountItemDto> {
    const account = await accounts.findById(id);
    if (!account) throw notFound('Akun tidak ditemukan.');
    const [dto] = await items([account]);
    return dto!;
  }

  return {
    async list(): Promise<SocialAccountItemDto[]> {
      return items(await accounts.listAll());
    },

    get: item,

    /**
     * "Tes token": the Instagram accounts the token can publish to, so the user can pick
     * one when a business-portfolio token reaches several. Nothing is stored.
     */
    async lookupInstagram(accessToken: string): Promise<InstagramAccountOption[]> {
      const found = await accountsForToken(accessToken);
      const existing = await accounts.findByExternalIds(
        'instagram',
        found.map((account) => account.userId),
      );
      return found.map((account) => ({
        id: account.userId,
        username: account.username,
        existingAccountId:
          existing.find((row) => row.externalAccountId === account.userId)?.id ?? null,
      }));
    },

    /** Adds the Instagram account, or gives an existing one its new token. */
    async connectInstagram(
      ctx: AuthContext,
      input: ConnectInstagramRequest,
    ): Promise<SocialAccountItemDto> {
      if (!cipher.configured) throw credentialsKeyError(new CredentialsKeyMissingError());
      const account = pickAccount(
        await accountsForToken(input.accessToken),
        input.instagramAccountId,
      );

      let id: string;
      try {
        id = await db.transaction(async (tx) => {
          const repo = createAccountsRepository(tx);
          const [existing] = await repo.findByExternalIds('instagram', [account.userId]);
          const accountId = existing?.id ?? randomUUID();
          const connection = {
            username: account.username,
            accountType: account.accountType,
            credentialsScope: accountId,
            encryptedCredentials: cipher.encrypt(
              { accessToken: input.accessToken },
              credentialsContext(accountId, 'instagram'),
            ),
          };
          if (existing) await repo.reconnect(existing.id, connection);
          else
            await repo.insert({
              id: accountId,
              platform: 'instagram',
              externalAccountId: account.userId,
              ...connection,
            });
          return accountId;
        });
      } catch (error) {
        if (isUniqueViolation(error))
          throw fieldError('accessToken', 'Akun ini baru saja ditambahkan. Coba lagi.');
        throw credentialsKeyError(error);
      }

      logger.info('Social account connected', {
        actorId: ctx.user.id,
        accountId: id,
        platform: 'instagram',
      });
      return item(id);
    },

    /** Removes an account that no idea uses and nothing holds (collected data goes too). */
    async remove(ctx: AuthContext, id: string): Promise<void> {
      const current = await item(id);
      if (current.usage.ideas.length > 0)
        throw conflict(
          `Akun ini masih dipakai ${current.usage.ideas.map((idea) => `Ide #${idea.ideaNumber}`).join(', ')} di Publisher. Lepaskan dulu dari ide tersebut.`,
        );
      if (current.usage.busyReason) throw conflict(`${current.usage.busyReason}.`);
      try {
        await accounts.delete(id);
      } catch (error) {
        if (isForeignKeyViolation(error))
          throw conflict('Akun ini masih dipakai. Muat ulang halaman lalu coba lagi.');
        throw error;
      }
      logger.info('Social account removed', { actorId: ctx.user.id, accountId: id });
    },

    // ---- Publisher ideas ------------------------------------------------------------

    /** The idea publishes to this account on the account's platform. */
    async linkToBatch(
      ctx: AuthContext,
      batchId: string,
      platform: SocialPlatform,
      accountId: string,
    ): Promise<BatchDetailDto> {
      const account = await accounts.findById(accountId);
      if (!account || account.platform !== platform)
        throw fieldError('accountId', 'Akun tidak ditemukan untuk platform ini.');
      await db.transaction(async (tx) => {
        const working = await loadWorkingSet(tx, batchId, new Date(), { forUpdate: true });
        assertNotArchived(working.batch);
        // Selesai may change its account too (it becomes Draft).
        assertDraft(await reopenIfCompleted(tx, working.batch), 'Mengganti akun');
        if (!batchPlatforms(working.batch).includes(platform))
          throw fieldError('accountId', 'Centang platform ini pada pilihan media sosial dulu.');
        await createAccountsRepository(tx).link(batchId, platform, accountId);
      });
      logger.info('Publisher idea account linked', {
        actorId: ctx.user.id,
        batchId,
        platform,
        accountId,
      });
      return loadBatchDetail(db, batchId);
    },

    async unlinkFromBatch(
      ctx: AuthContext,
      batchId: string,
      platform: SocialPlatform,
    ): Promise<BatchDetailDto> {
      await db.transaction(async (tx) => {
        const working = await loadWorkingSet(tx, batchId, new Date(), { forUpdate: true });
        assertDraft(await reopenIfCompleted(tx, working.batch), 'Melepas akun');
        await createAccountsRepository(tx).unlink(batchId, platform);
      });
      logger.info('Publisher idea account unlinked', { actorId: ctx.user.id, batchId, platform });
      return loadBatchDetail(db, batchId);
    },
  };
}

export type AccountsService = ReturnType<typeof createAccountsService>;
