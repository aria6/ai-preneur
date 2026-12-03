import type { Database, SmAccountRow } from '@ai-preneur/database';

import { conflict, notFound } from '../../../core/errors.js';
import { parseInstagramCredentials } from '../publishers/instagram.publisher.js';
import { createAccountsRepository } from '../repositories/accounts.repository.js';
import { credentialsContext, type CredentialsCipher } from '../security/credentials-cipher.js';
import { credentialsKeyError } from './batch-context.js';

export interface InstagramAccess {
  account: SmAccountRow;
  accessToken: string;
}

/**
 * An Instagram account (Akun Sosial Media) and its decrypted token, for the read-only
 * agents (Performance AIgent, Data Collection AIgent, Social Media Manager). Throws a
 * message the page can show when something is missing.
 */
export function createInstagramAccess(deps: { db: Database; cipher: CredentialsCipher }) {
  const accounts = createAccountsRepository(deps.db);

  /** The usable account and token, or the reason there is none (not thrown). */
  async function resolve(
    accountId: string,
  ): Promise<
    { account: SmAccountRow } & (
      { accessToken: string; problem: null } | { accessToken: null; problem: Error }
    )
  > {
    const account = await accounts.findById(accountId);
    if (!account || account.platform !== 'instagram') throw notFound('Akun tidak ditemukan.');
    if (account.status === 'error') {
      return {
        account,
        accessToken: null,
        problem: conflict(
          account.lastError ??
            'Akun Instagram ini bermasalah. Hubungkan ulang di menu Akun Sosial Media.',
        ),
      };
    }
    try {
      const { accessToken } = parseInstagramCredentials(
        deps.cipher.decrypt(
          account.encryptedCredentials,
          credentialsContext(account.credentialsScope, 'instagram'),
        ),
      );
      return { account, accessToken, problem: null };
    } catch (error) {
      const keyError = credentialsKeyError(error);
      return {
        account,
        accessToken: null,
        problem:
          keyError !== error && keyError instanceof Error
            ? keyError
            : conflict(
                'Kredensial Instagram tidak terbaca. Hubungkan ulang di menu Akun Sosial Media.',
              ),
      };
    }
  }

  return {
    resolve,
    async load(accountId: string): Promise<InstagramAccess> {
      const result = await resolve(accountId);
      if (result.problem) throw result.problem;
      return { account: result.account, accessToken: result.accessToken };
    },
  };
}
