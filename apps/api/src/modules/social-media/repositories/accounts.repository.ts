import {
  and,
  asc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  lt,
  or,
  smAccountHolds,
  smAccounts,
  smBatchAccounts,
  smBatches,
  sql,
  type DatabaseExecutor,
  type SmAccountHoldRow,
  type SmAccountRow,
  type SmBatchRow,
} from '@ai-preneur/database';

export type AccountPlatform = SmAccountRow['platform'];

/** An account as used by one idea (the idea's link carries the batch id). */
export type LinkedAccount = SmAccountRow & { batchId: string };

const linkedColumns = { ...getTableColumns(smAccounts), batchId: smBatchAccounts.batchId };

/**
 * Akun Sosial Media: one registry of platform accounts. Ideas (batches) link to one
 * account per platform (sm_batch_accounts); other features reserve an account with a
 * hold (sm_account_holds).
 */
export function createAccountsRepository(db: DatabaseExecutor) {
  const linked = () =>
    db
      .select(linkedColumns)
      .from(smBatchAccounts)
      .innerJoin(smAccounts, eq(smAccounts.id, smBatchAccounts.accountId));

  return {
    async listByBatch(batchId: string): Promise<LinkedAccount[]> {
      return linked().where(eq(smBatchAccounts.batchId, batchId));
    },

    async listByBatches(batchIds: readonly string[]): Promise<LinkedAccount[]> {
      if (batchIds.length === 0) return [];
      return linked().where(inArray(smBatchAccounts.batchId, [...batchIds]));
    },

    async findForBatch(
      batchId: string,
      platform: AccountPlatform,
    ): Promise<LinkedAccount | undefined> {
      const [row] = await linked()
        .where(and(eq(smBatchAccounts.batchId, batchId), eq(smBatchAccounts.platform, platform)))
        .limit(1);
      return row;
    },

    // ---- Registry ---------------------------------------------------------------------

    async listAll(): Promise<SmAccountRow[]> {
      return db
        .select()
        .from(smAccounts)
        .orderBy(asc(smAccounts.platform), asc(smAccounts.username), asc(smAccounts.createdAt));
    },

    async findById(id: string): Promise<SmAccountRow | undefined> {
      const [row] = await db.select().from(smAccounts).where(eq(smAccounts.id, id));
      return row;
    },

    /** Accounts of a platform with one of these platform account IDs. */
    async findByExternalIds(
      platform: AccountPlatform,
      externalAccountIds: readonly string[],
    ): Promise<SmAccountRow[]> {
      if (externalAccountIds.length === 0) return [];
      return db
        .select()
        .from(smAccounts)
        .where(
          and(
            eq(smAccounts.platform, platform),
            inArray(smAccounts.externalAccountId, [...externalAccountIds]),
          ),
        );
    },

    /** Adds an account (throws a unique violation when that platform account exists). */
    async insert(values: {
      id: string;
      platform: AccountPlatform;
      externalAccountId: string;
      username: string | null;
      accountType: string | null;
      encryptedCredentials: string;
      credentialsScope: string;
    }): Promise<SmAccountRow> {
      const [row] = await db.insert(smAccounts).values(values).returning();
      return row!;
    },

    /** A new token for an existing account ("Hubungkan ulang"). */
    async reconnect(
      id: string,
      values: {
        username: string | null;
        accountType: string | null;
        encryptedCredentials: string;
        credentialsScope: string;
      },
    ): Promise<void> {
      await db
        .update(smAccounts)
        .set({
          ...values,
          status: 'connected',
          lastError: null,
          tokenExpiresAt: null,
          lastCheckedAt: sql`now()`,
        })
        .where(eq(smAccounts.id, id));
    },

    /** Row locks on accounts (serialises taking an account for a schedule/campaign). */
    async lock(ids: readonly string[]): Promise<void> {
      if (ids.length === 0) return;
      await db
        .select({ id: smAccounts.id })
        .from(smAccounts)
        .where(inArray(smAccounts.id, [...ids]))
        .for('update');
    },

    async delete(id: string): Promise<void> {
      await db.delete(smAccounts).where(eq(smAccounts.id, id));
    },

    /**
     * Connected accounts whose token should be refreshed or checked: not checked for
     * 24 h (Instagram refuses younger tokens) and with no known expiry (unknown, or a
     * token that never expires) or one closer than `refreshWithinDays`.
     */
    async findDueForRefresh(
      platform: AccountPlatform,
      refreshWithinDays: number,
    ): Promise<SmAccountRow[]> {
      return db
        .select()
        .from(smAccounts)
        .where(
          and(
            eq(smAccounts.platform, platform),
            eq(smAccounts.status, 'connected'),
            lt(smAccounts.lastCheckedAt, sql`now() - interval '24 hours'`),
            or(
              isNull(smAccounts.tokenExpiresAt),
              lt(
                smAccounts.tokenExpiresAt,
                sql`now() + make_interval(days => ${refreshWithinDays})`,
              ),
            ),
          ),
        );
    },

    /**
     * Stores a refreshed (or re-checked) token — only if nobody reconnected the account
     * meanwhile. `tokenExpiresAt: null` = the token never expires.
     */
    async replaceCredentials(
      id: string,
      previousEncrypted: string,
      encryptedCredentials: string,
      tokenExpiresAt: Date | null,
    ): Promise<void> {
      await db
        .update(smAccounts)
        .set({
          encryptedCredentials,
          tokenExpiresAt,
          status: 'connected',
          lastError: null,
          lastCheckedAt: sql`now()`,
        })
        .where(and(eq(smAccounts.id, id), eq(smAccounts.encryptedCredentials, previousEncrypted)));
    },

    /** Records a check that changed nothing (e.g. a temporary refresh failure). */
    async touch(id: string): Promise<void> {
      await db
        .update(smAccounts)
        .set({ lastCheckedAt: sql`now()` })
        .where(eq(smAccounts.id, id));
    },

    /** The token no longer works: the account needs a new token in Akun Sosial Media. */
    async markError(id: string, message: string, previousEncrypted?: string): Promise<void> {
      await db
        .update(smAccounts)
        .set({ status: 'error', lastError: message.slice(0, 500), lastCheckedAt: sql`now()` })
        .where(
          previousEncrypted
            ? and(eq(smAccounts.id, id), eq(smAccounts.encryptedCredentials, previousEncrypted))
            : eq(smAccounts.id, id),
        );
    },

    // ---- Ideas (batch links) -------------------------------------------------------

    /** Points the idea's platform at an account (replaces the previous one). */
    async link(batchId: string, platform: AccountPlatform, accountId: string): Promise<void> {
      await db
        .insert(smBatchAccounts)
        .values({ batchId, platform, accountId })
        .onConflictDoUpdate({
          target: [smBatchAccounts.batchId, smBatchAccounts.platform],
          set: { accountId, createdAt: sql`now()` },
        });
    },

    async unlink(batchId: string, platform: AccountPlatform): Promise<void> {
      await db
        .delete(smBatchAccounts)
        .where(and(eq(smBatchAccounts.batchId, batchId), eq(smBatchAccounts.platform, platform)));
    },

    /** The ideas that use these accounts. */
    async ideasOf(
      accountIds: readonly string[],
    ): Promise<{ accountId: string; batch: SmBatchRow }[]> {
      if (accountIds.length === 0) return [];
      return db
        .select({ accountId: smBatchAccounts.accountId, batch: smBatches })
        .from(smBatchAccounts)
        .innerJoin(smBatches, eq(smBatches.id, smBatchAccounts.batchId))
        .where(inArray(smBatchAccounts.accountId, [...accountIds]))
        .orderBy(asc(smBatches.ideaNumber));
    },

    // ---- Holds (reservations by other features) ---------------------------------------

    async holdsOf(accountIds: readonly string[]): Promise<SmAccountHoldRow[]> {
      if (accountIds.length === 0) return [];
      return db
        .select()
        .from(smAccountHolds)
        .where(inArray(smAccountHolds.accountId, [...accountIds]));
    },

    /** Throws a unique violation when the account is already held. */
    async insertHold(values: { accountId: string; holderRef: string; label: string }) {
      await db.insert(smAccountHolds).values(values);
    },

    async releaseHold(holderRef: string): Promise<void> {
      await db.delete(smAccountHolds).where(eq(smAccountHolds.holderRef, holderRef));
    },
  };
}
