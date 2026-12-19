import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  lte,
  or,
  smAdminItems,
  smAdminProfiles,
  smAdminSettings,
  smCollectedPosts,
  smComments,
  smDmConversations,
  smDmMessages,
  sql,
  type DatabaseExecutor,
  type SmAdminItemRow,
  type SmAdminProfileRow,
  type SmCollectedPostRow,
  type SmCommentRow,
  type SmDmConversationRow,
  type SmDmMessageRow,
} from '@ai-preneur/database';
import type { AdminCountsDto, AdminItemStatus, AdminSettings } from '@ai-preneur/shared';

export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  pullMinutes: 15,
  sendGapMinMinutes: 2,
  sendGapMaxMinutes: 8,
};

/** States in which a DM item can still change (a new message re-opens it). */
const REOPENABLE: AdminItemStatus[] = [
  'pending',
  'review',
  'needs_owner',
  'not_needed',
  'approved',
  'failed',
];

export type ProfilePatch = Partial<
  Pick<
    SmAdminProfileRow,
    | 'enabled'
    | 'enabledAt'
    | 'notes'
    | 'notesSource'
    | 'notesStatus'
    | 'notesError'
    | 'notesUpdatedAt'
    | 'lastPullAt'
    | 'lastPullError'
    | 'inboxSyncedAt'
    | 'autoEnabled'
    | 'autoCommentLabels'
    | 'autoDmLabels'
    | 'autoDailyLimit'
    | 'activeStartHour'
    | 'activeEndHour'
  >
>;

export type ItemPatch = Partial<
  Omit<SmAdminItemRow, 'id' | 'accountId' | 'sourceId' | 'createdAt'>
>;

/** An item with what it answers (comment + post, or conversation + latest message). */
export interface ItemWithContext {
  item: SmAdminItemRow;
  comment: SmCommentRow | null;
  post: SmCollectedPostRow | null;
  conversation: SmDmConversationRow | null;
  message: SmDmMessageRow | null;
}

export function createAdminRepository(db: DatabaseExecutor) {
  const withContext = () =>
    db
      .select({
        item: smAdminItems,
        comment: smComments,
        post: smCollectedPosts,
        conversation: smDmConversations,
        message: smDmMessages,
      })
      .from(smAdminItems)
      .leftJoin(smComments, eq(smComments.id, smAdminItems.commentId))
      .leftJoin(smCollectedPosts, eq(smCollectedPosts.id, smComments.postId))
      .leftJoin(smDmConversations, eq(smDmConversations.id, smAdminItems.conversationId))
      .leftJoin(smDmMessages, eq(smDmMessages.id, smAdminItems.triggerMessageId));

  return {
    // ---- Settings ----

    async getSettings(): Promise<AdminSettings> {
      const [row] = await db
        .select({
          pullMinutes: smAdminSettings.pullMinutes,
          sendGapMinMinutes: smAdminSettings.sendGapMinMinutes,
          sendGapMaxMinutes: smAdminSettings.sendGapMaxMinutes,
        })
        .from(smAdminSettings)
        .where(eq(smAdminSettings.id, 1))
        .limit(1);
      return row ?? DEFAULT_ADMIN_SETTINGS;
    },

    async saveSettings(values: AdminSettings): Promise<void> {
      await db
        .insert(smAdminSettings)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: smAdminSettings.id, set: values });
    },

    // ---- Profiles ----

    async findProfile(accountId: string): Promise<SmAdminProfileRow | undefined> {
      const [row] = await db
        .select()
        .from(smAdminProfiles)
        .where(eq(smAdminProfiles.accountId, accountId))
        .limit(1);
      return row;
    },

    async listProfiles(accountIds: readonly string[]): Promise<SmAdminProfileRow[]> {
      if (accountIds.length === 0) return [];
      return db
        .select()
        .from(smAdminProfiles)
        .where(inArray(smAdminProfiles.accountId, [...accountIds]));
    },

    async listEnabledProfiles(): Promise<SmAdminProfileRow[]> {
      return db.select().from(smAdminProfiles).where(eq(smAdminProfiles.enabled, true));
    },

    async ensureProfile(accountId: string): Promise<SmAdminProfileRow> {
      await db.insert(smAdminProfiles).values({ accountId }).onConflictDoNothing();
      const [row] = await db
        .select()
        .from(smAdminProfiles)
        .where(eq(smAdminProfiles.accountId, accountId))
        .limit(1);
      return row!;
    },

    async updateProfile(accountId: string, patch: ProfilePatch): Promise<SmAdminProfileRow> {
      const [row] = await db
        .update(smAdminProfiles)
        .set(patch)
        .where(eq(smAdminProfiles.accountId, accountId))
        .returning();
      return row!;
    },

    /** Takes the queued Catatan Akun draft (status queued → running). */
    async claimNotesJob(): Promise<SmAdminProfileRow | undefined> {
      const [queued] = await db
        .select({ id: smAdminProfiles.id })
        .from(smAdminProfiles)
        .where(eq(smAdminProfiles.notesStatus, 'queued'))
        .orderBy(smAdminProfiles.updatedAt)
        .limit(1);
      if (!queued) return undefined;
      const [row] = await db
        .update(smAdminProfiles)
        .set({ notesStatus: 'running' })
        .where(and(eq(smAdminProfiles.id, queued.id), eq(smAdminProfiles.notesStatus, 'queued')))
        .returning();
      return row;
    },

    /** Notes drafts left running by a stopped server go back to the queue. */
    async requeueRunningNotes(): Promise<void> {
      await db
        .update(smAdminProfiles)
        .set({ notesStatus: 'queued' })
        .where(eq(smAdminProfiles.notesStatus, 'running'));
    },

    // ---- Inbox sync ----

    /**
     * Audience comments since `since` that have no item yet and that the account has not
     * answered in their thread (an own comment later in the same thread).
     */
    async unansweredComments(sourceId: string, since: Date, limit: number) {
      return db
        .select({ comment: smComments })
        .from(smComments)
        .where(
          and(
            eq(smComments.sourceId, sourceId),
            eq(smComments.isFromAccount, false),
            gte(smComments.commentedAt, since),
            sql`not exists (select 1 from sm_admin_items i where i.comment_id = ${smComments.id})`,
            sql`not exists (
              select 1 from sm_comments o
              where o.source_id = ${smComments.sourceId}
                and o.is_from_account
                and coalesce(o.parent_external_id, o.external_comment_id)
                    = coalesce(${smComments.parentExternalId}, ${smComments.externalCommentId})
                and o.commented_at > ${smComments.commentedAt}
            )`,
          ),
        )
        .orderBy(smComments.commentedAt)
        .limit(limit);
    },

    /** Conversations whose latest message (since `since`) came from the other person. */
    async conversationsAwaitingReply(
      sourceId: string,
      since: Date,
    ): Promise<Array<{ conversationId: string; message: SmDmMessageRow }>> {
      const latest = await db
        .selectDistinctOn([smDmMessages.conversationId], { message: smDmMessages })
        .from(smDmMessages)
        .where(and(eq(smDmMessages.sourceId, sourceId), gte(smDmMessages.sentAt, since)))
        .orderBy(smDmMessages.conversationId, desc(smDmMessages.sentAt), desc(smDmMessages.id));
      return latest
        .filter((row) => !row.message.isFromAccount)
        .map((row) => ({ conversationId: row.message.conversationId, message: row.message }));
    },

    async findOpenDmItem(conversationId: string): Promise<SmAdminItemRow | undefined> {
      const [row] = await db
        .select()
        .from(smAdminItems)
        .where(
          and(
            eq(smAdminItems.conversationId, conversationId),
            sql`${smAdminItems.status} not in ('sent', 'skipped', 'expired')`,
          ),
        )
        .limit(1);
      return row;
    },

    async hasItemForMessage(messageId: string): Promise<boolean> {
      const [row] = await db
        .select({ id: smAdminItems.id })
        .from(smAdminItems)
        .where(eq(smAdminItems.triggerMessageId, messageId))
        .limit(1);
      return Boolean(row);
    },

    /** Adds items; duplicates (comment already in the inbox) are ignored. Returns count. */
    async insertItems(
      values: Array<
        Pick<
          SmAdminItemRow,
          | 'accountId'
          | 'sourceId'
          | 'kind'
          | 'commentId'
          | 'conversationId'
          | 'triggerMessageId'
          | 'incomingAt'
        >
      >,
    ): Promise<number> {
      if (values.length === 0) return 0;
      const rows = await db
        .insert(smAdminItems)
        .values(values)
        .onConflictDoNothing()
        .returning({ id: smAdminItems.id });
      return rows.length;
    },

    /** A new message in a DM with an open item: the item starts over (redrafted). */
    async reopenDmItem(itemId: string, message: SmDmMessageRow): Promise<void> {
      await db
        .update(smAdminItems)
        .set({
          triggerMessageId: message.id,
          incomingAt: message.sentAt,
          status: 'pending',
          draft: null,
          aiNote: null,
          sendAfter: null,
          errorMessage: null,
        })
        .where(and(eq(smAdminItems.id, itemId), inArray(smAdminItems.status, REOPENABLE)));
    },

    /** DMs older than the reply window can no longer be answered. */
    async expireDms(before: Date): Promise<number> {
      const rows = await db
        .update(smAdminItems)
        .set({ status: 'expired', sendAfter: null })
        .where(
          and(
            eq(smAdminItems.kind, 'dm'),
            lt(smAdminItems.incomingAt, before),
            inArray(smAdminItems.status, [...REOPENABLE, 'drafting']),
          ),
        )
        .returning({ id: smAdminItems.id });
      return rows.length;
    },

    // ---- AI drafting ----

    /** Drafting left behind by a stopped server goes back to the queue. */
    async requeueStaleDrafting(before: Date): Promise<void> {
      await db
        .update(smAdminItems)
        .set({ status: 'pending' })
        .where(and(eq(smAdminItems.status, 'drafting'), lt(smAdminItems.updatedAt, before)));
    },

    /** The account with the oldest waiting item, and up to `limit` of its items → drafting. */
    async claimPending(limit: number): Promise<SmAdminItemRow[]> {
      const [first] = await db
        .select({ accountId: smAdminItems.accountId })
        .from(smAdminItems)
        .where(eq(smAdminItems.status, 'pending'))
        .orderBy(smAdminItems.incomingAt)
        .limit(1);
      if (!first) return [];
      const ids = await db
        .select({ id: smAdminItems.id })
        .from(smAdminItems)
        .where(and(eq(smAdminItems.accountId, first.accountId), eq(smAdminItems.status, 'pending')))
        .orderBy(smAdminItems.incomingAt)
        .limit(limit);
      if (ids.length === 0) return [];
      return db
        .update(smAdminItems)
        .set({ status: 'drafting' })
        .where(
          and(
            inArray(
              smAdminItems.id,
              ids.map((row) => row.id),
            ),
            eq(smAdminItems.status, 'pending'),
          ),
        )
        .returning();
    },

    /** Writes the AI result only if the item is still being drafted (not reopened). */
    async saveDraft(itemId: string, patch: ItemPatch): Promise<boolean> {
      const rows = await db
        .update(smAdminItems)
        .set(patch)
        .where(and(eq(smAdminItems.id, itemId), eq(smAdminItems.status, 'drafting')))
        .returning({ id: smAdminItems.id });
      return rows.length > 0;
    },

    async releaseDrafting(itemIds: readonly string[]): Promise<void> {
      if (itemIds.length === 0) return;
      await db
        .update(smAdminItems)
        .set({ status: 'pending' })
        .where(and(inArray(smAdminItems.id, [...itemIds]), eq(smAdminItems.status, 'drafting')));
    },

    /** The account's latest sent replies (the AI avoids repeating their openings). */
    async recentReplies(accountId: string, limit: number): Promise<string[]> {
      const rows = await db
        .select({ text: smAdminItems.finalText })
        .from(smAdminItems)
        .where(and(eq(smAdminItems.accountId, accountId), eq(smAdminItems.status, 'sent')))
        .orderBy(desc(smAdminItems.sentAt))
        .limit(limit);
      return rows.flatMap((row) => (row.text ? [row.text] : []));
    },

    /** Recent audience comments and DM messages (for the Catatan Akun draft). */
    async audienceSamples(sourceId: string, limit: number): Promise<string[]> {
      const [comments, messages] = await Promise.all([
        db
          .select({ text: smComments.text })
          .from(smComments)
          .where(and(eq(smComments.sourceId, sourceId), eq(smComments.isFromAccount, false)))
          .orderBy(desc(smComments.commentedAt))
          .limit(limit),
        db
          .select({ text: smDmMessages.text })
          .from(smDmMessages)
          .where(and(eq(smDmMessages.sourceId, sourceId), eq(smDmMessages.isFromAccount, false)))
          .orderBy(desc(smDmMessages.sentAt))
          .limit(limit),
      ]);
      // Longer texts say more than "🔥".
      return [...comments, ...messages]
        .map((row) => row.text.trim())
        .filter((text) => text.length >= 12)
        .slice(0, limit);
    },

    // ---- Reading ----

    /** Items of an account whose comment/message came in between `from` and `to`. */
    async itemsInPeriod(accountId: string, from: Date, to: Date) {
      return db
        .select({
          kind: smAdminItems.kind,
          label: smAdminItems.label,
          status: smAdminItems.status,
          priority: smAdminItems.priority,
          incomingAt: smAdminItems.incomingAt,
          commentText: smComments.text,
          messageText: smDmMessages.text,
        })
        .from(smAdminItems)
        .leftJoin(smComments, eq(smComments.id, smAdminItems.commentId))
        .leftJoin(smDmMessages, eq(smDmMessages.id, smAdminItems.triggerMessageId))
        .where(
          and(
            eq(smAdminItems.accountId, accountId),
            gte(smAdminItems.incomingAt, from),
            lte(smAdminItems.incomingAt, to),
          ),
        )
        .orderBy(desc(smAdminItems.priority), desc(smAdminItems.incomingAt));
    },

    async findItem(itemId: string): Promise<ItemWithContext | undefined> {
      const [row] = await withContext().where(eq(smAdminItems.id, itemId)).limit(1);
      return row;
    },

    async findItems(itemIds: readonly string[]): Promise<ItemWithContext[]> {
      if (itemIds.length === 0) return [];
      return withContext().where(inArray(smAdminItems.id, [...itemIds]));
    },

    async listItems(
      accountId: string,
      filter: { statuses: readonly AdminItemStatus[]; kind?: 'comment' | 'dm' | undefined },
      page: { limit: number; offset: number },
      order: 'inbox' | 'recent',
    ): Promise<{ rows: ItemWithContext[]; total: number }> {
      const conditions = [
        eq(smAdminItems.accountId, accountId),
        inArray(smAdminItems.status, [...filter.statuses]),
      ];
      if (filter.kind) conditions.push(eq(smAdminItems.kind, filter.kind));
      const where = and(...conditions);
      const orderBy =
        order === 'inbox'
          ? [desc(smAdminItems.priority), smAdminItems.incomingAt]
          : [desc(smAdminItems.updatedAt)];
      const [rows, [total]] = await Promise.all([
        withContext()
          .where(where)
          .orderBy(...orderBy)
          .limit(page.limit)
          .offset(page.offset),
        db.select({ value: count() }).from(smAdminItems).where(where),
      ]);
      return { rows, total: total?.value ?? 0 };
    },

    async countsByAccount(accountIds: readonly string[]): Promise<Map<string, AdminCountsDto>> {
      const result = new Map<string, AdminCountsDto>();
      if (accountIds.length === 0) return result;
      const rows = await db
        .select({
          accountId: smAdminItems.accountId,
          status: smAdminItems.status,
          value: count(),
        })
        .from(smAdminItems)
        .where(inArray(smAdminItems.accountId, [...accountIds]))
        .groupBy(smAdminItems.accountId, smAdminItems.status);
      for (const id of accountIds) {
        const of = (...statuses: AdminItemStatus[]) =>
          rows
            .filter((row) => row.accountId === id && statuses.includes(row.status))
            .reduce((sum, row) => sum + row.value, 0);
        result.set(id, {
          review: of('review', 'needs_owner'),
          needsOwner: of('needs_owner'),
          pending: of('pending', 'drafting'),
          notNeeded: of('not_needed'),
          scheduled: of('approved', 'sending'),
          failed: of('failed'),
        });
      }
      return result;
    },

    /** The comment's thread: its top-level comment and every reply, oldest first. */
    async commentThread(sourceId: string, comment: SmCommentRow): Promise<SmCommentRow[]> {
      const root = comment.parentExternalId ?? comment.externalCommentId;
      return db
        .select()
        .from(smComments)
        .where(
          and(
            eq(smComments.sourceId, sourceId),
            or(eq(smComments.externalCommentId, root), eq(smComments.parentExternalId, root)),
          ),
        )
        .orderBy(smComments.commentedAt);
    },

    async conversationMessages(conversationId: string): Promise<SmDmMessageRow[]> {
      return db
        .select()
        .from(smDmMessages)
        .where(eq(smDmMessages.conversationId, conversationId))
        .orderBy(smDmMessages.sentAt, smDmMessages.id);
    },

    // ---- Mode Otomatis ----

    /** Automatic replies of the account scheduled since `since`. */
    async countAutoSince(accountId: string, since: Date): Promise<number> {
      const [row] = await db
        .select({ value: count() })
        .from(smAdminItems)
        .where(
          and(
            eq(smAdminItems.accountId, accountId),
            eq(smAdminItems.autoApproved, true),
            gte(smAdminItems.decidedAt, since),
          ),
        );
      return row?.value ?? 0;
    },

    /** Owner-approved drafts per kind and label, and how many went out unchanged. */
    async approvalStats(accountId: string) {
      return db
        .select({
          kind: smAdminItems.kind,
          label: smAdminItems.label,
          approved: count(),
          unchanged:
            sql<number>`count(*) filter (where btrim(${smAdminItems.finalText}) = btrim(${smAdminItems.draft}))`.mapWith(
              Number,
            ),
        })
        .from(smAdminItems)
        .where(
          and(
            eq(smAdminItems.accountId, accountId),
            eq(smAdminItems.autoApproved, false),
            inArray(smAdminItems.status, ['approved', 'sending', 'sent']),
            isNotNull(smAdminItems.draft),
            isNotNull(smAdminItems.finalText),
            isNotNull(smAdminItems.label),
          ),
        )
        .groupBy(smAdminItems.kind, smAdminItems.label);
    },

    // ---- Decisions and sending ----

    async updateItem(
      itemId: string,
      fromStatuses: readonly AdminItemStatus[],
      patch: ItemPatch,
    ): Promise<SmAdminItemRow | undefined> {
      const [row] = await db
        .update(smAdminItems)
        .set(patch)
        .where(and(eq(smAdminItems.id, itemId), inArray(smAdminItems.status, [...fromStatuses])))
        .returning();
      return row;
    },

    /** The latest planned/actual send time of the account (gaps are counted from it). */
    async lastSendSlot(accountId: string): Promise<Date | null> {
      const [row] = await db
        .select({
          at: sql<Date | null>`max(coalesce(${smAdminItems.sentAt}, ${smAdminItems.sendAfter}))`.mapWith(
            (value: unknown) => (value ? new Date(value as string) : null),
          ),
        })
        .from(smAdminItems)
        .where(
          and(
            eq(smAdminItems.accountId, accountId),
            inArray(smAdminItems.status, ['approved', 'sending', 'sent']),
          ),
        );
      return row?.at ?? null;
    },

    /** The next approved reply whose time has come → sending. */
    async claimDue(now: Date): Promise<SmAdminItemRow | undefined> {
      const [due] = await db
        .select({ id: smAdminItems.id })
        .from(smAdminItems)
        .where(
          and(
            eq(smAdminItems.status, 'approved'),
            isNotNull(smAdminItems.sendAfter),
            lte(smAdminItems.sendAfter, now),
          ),
        )
        .orderBy(smAdminItems.sendAfter)
        .limit(1);
      if (!due) return undefined;
      const [row] = await db
        .update(smAdminItems)
        .set({ status: 'sending' })
        .where(and(eq(smAdminItems.id, due.id), eq(smAdminItems.status, 'approved')))
        .returning();
      return row;
    },

    /**
     * Sends cut off by a server stop: never retried automatically (the reply may already
     * be on Instagram), the owner decides.
     */
    async failStaleSending(before: Date, message: string): Promise<void> {
      await db
        .update(smAdminItems)
        .set({ status: 'failed', errorMessage: message })
        .where(and(eq(smAdminItems.status, 'sending'), lt(smAdminItems.updatedAt, before)));
    },
  };
}

export type AdminRepository = ReturnType<typeof createAdminRepository>;
