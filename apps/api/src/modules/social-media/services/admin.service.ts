import type { Database, SmAccountRow, SmAdminProfileRow } from '@ai-preneur/database';
import {
  ADMIN_AUTO_LABELS,
  ADMIN_DM_REPLY_WINDOW_HOURS,
  ADMIN_LABELS,
  ADMIN_TAB_STATUSES,
  type AdminAccountDto,
  type AdminAutoLabel,
  type AdminAutoResponse,
  type AdminAutoSettings,
  type AdminContextLineDto,
  type AdminCountsDto,
  type AdminItemDetailResponse,
  type AdminItemDto,
  type AdminItemListQuery,
  type AdminItemPageDto,
  type AdminLabel,
  type AdminProfileDto,
  type AdminSettings,
  type ApproveAdminItemRequest,
  type RedraftAdminItemRequest,
  type UpdateAdminAutoRequest,
  type UpdateAdminSettingsRequest,
} from '@ai-preneur/shared';

import { conflict, notFound } from '../../../core/errors.js';
import type { Logger } from '../../../core/logger.js';
import type { AuthContext } from '../../iam/index.js';
import { createAccountsRepository } from '../repositories/accounts.repository.js';
import { createAdminRepository, type ItemWithContext } from '../repositories/admin.repository.js';
import { createCollectionRepository } from '../repositories/collection.repository.js';
import type { CredentialsCipher } from '../security/credentials-cipher.js';
import { toAccountItemDto } from '../social.mappers.js';
import { accountUsage } from './account-usage.js';
import { nextSendSlot, startOfDayWib } from './admin-schedule.js';
import { createInstagramAccess } from './instagram-access.js';

const ITEMS_PAGE_SIZE = 30;
const HOUR_MS = 3_600_000;

const iso = (date: Date | null | undefined) => date?.toISOString() ?? null;

const EMPTY_COUNTS: AdminCountsDto = {
  review: 0,
  needsOwner: 0,
  pending: 0,
  notNeeded: 0,
  scheduled: 0,
  failed: 0,
};

const ATTACHMENT_WORDS: Record<string, string> = {
  image: 'gambar',
  video: 'video',
  audio: 'pesan suara',
  file: 'file',
  share: 'postingan dibagikan',
  story: 'story',
};

/** A DM message as text: its words, or what was attached. */
export function messageText(message: { text: string; attachmentTypes: string[] }): string {
  if (message.text.trim()) return message.text;
  const kinds = message.attachmentTypes.map((type) => ATTACHMENT_WORDS[type] ?? 'lampiran');
  return kinds.length > 0 ? `(mengirim ${kinds.join(', ')})` : '(pesan tanpa teks)';
}

export function toProfileDto(profile: SmAdminProfileRow | undefined): AdminProfileDto {
  return {
    enabled: profile?.enabled ?? false,
    enabledAt: iso(profile?.enabledAt),
    notes: profile?.notes ?? '',
    notesSource: profile?.notesSource === 'ai' ? 'ai' : 'owner',
    notesStatus: profile?.notesStatus ?? 'idle',
    notesError: profile?.notesError ?? null,
    notesUpdatedAt: iso(profile?.notesUpdatedAt),
    lastPullAt: iso(profile?.lastPullAt),
    lastPullError: profile?.lastPullError ?? null,
  };
}

function toAutoSettings(profile: SmAdminProfileRow): AdminAutoSettings {
  const labels = (values: string[]) =>
    values.filter((value): value is AdminAutoLabel =>
      (ADMIN_AUTO_LABELS as readonly string[]).includes(value),
    );
  return {
    enabled: profile.autoEnabled,
    commentLabels: labels(profile.autoCommentLabels),
    dmLabels: labels(profile.autoDmLabels),
    dailyLimit: profile.autoDailyLimit,
    activeStartHour: profile.activeStartHour,
    activeEndHour: profile.activeEndHour,
  };
}

export function toItemDto(row: ItemWithContext): AdminItemDto {
  const { item, comment, post, conversation, message } = row;
  return {
    id: item.id,
    kind: item.kind,
    status: item.status,
    label: (item.label as AdminLabel | null) ?? null,
    aiNote: item.aiNote,
    confidence: item.confidence === 'high' || item.confidence === 'low' ? item.confidence : null,
    autoApproved: item.autoApproved,
    draft: item.draft,
    finalText: item.finalText,
    username: comment?.username ?? conversation?.participantUsername ?? null,
    text: comment ? comment.text : message ? messageText(message) : '',
    incomingAt: item.incomingAt.toISOString(),
    replyDeadline:
      item.kind === 'dm'
        ? new Date(item.incomingAt.getTime() + ADMIN_DM_REPLY_WINDOW_HOURS * HOUR_MS).toISOString()
        : null,
    sendAfter: iso(item.sendAfter),
    sentAt: iso(item.sentAt),
    errorMessage: item.errorMessage,
    post: post
      ? {
          caption: post.caption.slice(0, 300),
          permalink: post.permalink,
          thumbnailUrl: post.thumbnailUrl,
        }
      : null,
  };
}

/**
 * Admin Sosmed AIgent (pages and decisions). The background part — pulling, AI drafts,
 * sending — is the AdminRunner.
 */
export function createAdminService(deps: {
  db: Database;
  cipher: CredentialsCipher;
  logger: Logger;
  /** The running AdminRunner (pull now, wake after a decision), or null when disabled. */
  runner: {
    wake(): void;
    pullNow(accountId: string): void;
    isPulling(accountId: string): boolean;
  } | null;
}) {
  const { db, logger, runner } = deps;
  const repo = createAdminRepository(db);
  const accounts = createAccountsRepository(db);
  const collection = createCollectionRepository(db);
  const access = createInstagramAccess(deps);

  async function requireAccount(accountId: string): Promise<SmAccountRow> {
    const account = await accounts.findById(accountId);
    if (!account || account.platform !== 'instagram') throw notFound('Akun tidak ditemukan.');
    return account;
  }

  async function toAccountDtos(rows: SmAccountRow[]): Promise<AdminAccountDto[]> {
    const ids = rows.map((row) => row.id);
    const [usage, profiles, counts, sources] = await Promise.all([
      accountUsage(db, ids),
      repo.listProfiles(ids),
      repo.countsByAccount(ids),
      collection.listSources(ids),
    ]);
    const running = await collection.runningSourceIds(sources.map((source) => source.id));
    return Promise.all(
      rows.map(async (row) => {
        const source = sources.find((candidate) => candidate.accountId === row.id);
        const resolved = await access.resolve(row.id);
        return {
          ...toAccountItemDto(row, usage.get(row.id)!),
          admin: toProfileDto(profiles.find((profile) => profile.accountId === row.id)),
          counts: counts.get(row.id) ?? EMPTY_COUNTS,
          blockedReason: resolved.problem?.message ?? null,
          pulling:
            (source ? running.has(source.id) : false) || (runner?.isPulling(row.id) ?? false),
        };
      }),
    );
  }

  async function requireItem(itemId: string): Promise<ItemWithContext> {
    const row = await repo.findItem(itemId);
    if (!row) throw notFound('Pesan tidak ditemukan.');
    return row;
  }

  async function itemResponse(itemId: string): Promise<AdminItemDto> {
    return toItemDto(await requireItem(itemId));
  }

  return {
    async listAccounts(): Promise<AdminAccountDto[]> {
      const rows = (await accounts.listAll()).filter((row) => row.platform === 'instagram');
      return toAccountDtos(rows);
    },

    async getAccount(accountId: string): Promise<AdminAccountDto> {
      const [dto] = await toAccountDtos([await requireAccount(accountId)]);
      return dto!;
    },

    async setEnabled(ctx: AuthContext, accountId: string, enabled: boolean) {
      await requireAccount(accountId);
      const profile = await repo.ensureProfile(accountId);
      if (enabled && !profile.enabled) {
        const resolved = await access.resolve(accountId);
        if (resolved.problem) throw resolved.problem;
        // A fresh start: only comments/DMs from now (minus the backlog window) count.
        await repo.updateProfile(accountId, {
          enabled: true,
          enabledAt: new Date(),
          lastPullError: null,
          // Draft the Catatan Akun right away when it's still empty.
          ...(profile.notes.trim() === '' && profile.notesStatus === 'idle'
            ? { notesStatus: 'queued' as const, notesError: null }
            : {}),
        });
        runner?.pullNow(accountId);
      } else if (!enabled && profile.enabled) {
        await repo.updateProfile(accountId, { enabled: false });
      }
      logger.info('Admin Sosmed switched', { actorId: ctx.user.id, accountId, enabled });
      runner?.wake();
      return this.getAccount(accountId);
    },

    async saveNotes(ctx: AuthContext, accountId: string, notes: string) {
      await requireAccount(accountId);
      const profile = await repo.ensureProfile(accountId);
      if (profile.notesStatus === 'running') {
        throw conflict('AI sedang menulis draf Catatan Akun. Tunggu sampai selesai.');
      }
      await repo.updateProfile(accountId, {
        notes,
        notesSource: 'owner',
        notesStatus: 'idle',
        notesError: null,
        notesUpdatedAt: new Date(),
      });
      logger.info('Admin Sosmed notes saved', { actorId: ctx.user.id, accountId });
      return this.getAccount(accountId);
    },

    /** Queues an AI draft of the Catatan Akun (keeps what is already written). */
    async draftNotes(ctx: AuthContext, accountId: string) {
      await requireAccount(accountId);
      const profile = await repo.ensureProfile(accountId);
      if (profile.notesStatus === 'queued' || profile.notesStatus === 'running') {
        throw conflict('Draf Catatan Akun sedang dibuat.');
      }
      await repo.updateProfile(accountId, { notesStatus: 'queued', notesError: null });
      logger.info('Admin Sosmed notes draft requested', { actorId: ctx.user.id, accountId });
      runner?.wake();
      return this.getAccount(accountId);
    },

    async pullNow(accountId: string) {
      await requireAccount(accountId);
      const resolved = await access.resolve(accountId);
      if (resolved.problem) throw resolved.problem;
      if (!runner) throw conflict('Admin Sosmed tidak aktif di server (SOCIAL_ADMIN_ENABLED).');
      runner.pullNow(accountId);
      return this.getAccount(accountId);
    },

    async listItems(accountId: string, query: AdminItemListQuery): Promise<AdminItemPageDto> {
      await requireAccount(accountId);
      const { rows, total } = await repo.listItems(
        accountId,
        { statuses: ADMIN_TAB_STATUSES[query.tab], kind: query.kind },
        { limit: ITEMS_PAGE_SIZE, offset: (query.page - 1) * ITEMS_PAGE_SIZE },
        query.tab === 'review' ? 'inbox' : 'recent',
      );
      return { items: rows.map(toItemDto), page: query.page, pageSize: ITEMS_PAGE_SIZE, total };
    },

    async getItem(itemId: string): Promise<AdminItemDetailResponse> {
      const row = await requireItem(itemId);
      let context: AdminContextLineDto[] = [];
      if (row.comment) {
        const thread = await repo.commentThread(row.item.sourceId, row.comment);
        context = thread.map((comment) => ({
          username: comment.username,
          isFromAccount: comment.isFromAccount,
          text: comment.text,
          at: comment.commentedAt.toISOString(),
          isTarget: comment.id === row.comment!.id,
        }));
      } else if (row.item.conversationId) {
        const messages = await repo.conversationMessages(row.item.conversationId);
        context = messages.slice(-20).map((message) => ({
          username: message.senderUsername,
          isFromAccount: message.isFromAccount,
          text: messageText(message),
          at: message.sentAt.toISOString(),
          isTarget: message.id === row.item.triggerMessageId,
        }));
      }
      return { item: toItemDto(row), context };
    },

    /** Approves the reply (draft as is or edited); it is sent after a random gap. */
    async approve(ctx: AuthContext, itemId: string, input: ApproveAdminItemRequest) {
      const row = await requireItem(itemId);
      if (
        row.item.kind === 'dm' &&
        row.item.incomingAt.getTime() + ADMIN_DM_REPLY_WINDOW_HOURS * HOUR_MS <= Date.now()
      ) {
        throw conflict(
          'Batas 24 jam membalas DM ini sudah lewat, Instagram tidak mengizinkan balasan lagi.',
        );
      }
      const sendAfter = input.sendNow
        ? new Date()
        : await nextSendSlot(repo, row.item.accountId, await repo.getSettings());
      const updated = await repo.updateItem(
        itemId,
        ['review', 'needs_owner', 'not_needed', 'failed', 'skipped'],
        {
          status: 'approved',
          autoApproved: false,
          finalText: input.text,
          sendAfter,
          errorMessage: null,
          decidedById: ctx.user.id,
          decidedAt: new Date(),
        },
      );
      if (!updated) throw conflict('Pesan ini sudah berubah status. Muat ulang halaman.');
      runner?.wake();
      return itemResponse(itemId);
    },

    async skip(ctx: AuthContext, itemId: string) {
      await requireItem(itemId);
      const updated = await repo.updateItem(
        itemId,
        ['pending', 'review', 'needs_owner', 'not_needed', 'approved', 'failed'],
        { status: 'skipped', sendAfter: null, decidedById: ctx.user.id, decidedAt: new Date() },
      );
      if (!updated) throw conflict('Pesan ini sudah berubah status. Muat ulang halaman.');
      return itemResponse(itemId);
    },

    /** Back to the AI for a new draft, optionally with the owner's wish / missing answer. */
    async redraft(ctx: AuthContext, itemId: string, input: RedraftAdminItemRequest) {
      await requireItem(itemId);
      const updated = await repo.updateItem(
        itemId,
        ['review', 'needs_owner', 'not_needed', 'failed', 'skipped'],
        {
          status: 'pending',
          redraftNote: input.note || null,
          sendAfter: null,
          errorMessage: null,
          decidedById: ctx.user.id,
          decidedAt: new Date(),
        },
      );
      if (!updated) throw conflict('Pesan ini sudah berubah status. Muat ulang halaman.');
      runner?.wake();
      return itemResponse(itemId);
    },

    /** An approved reply waiting for its time is sent right away (no random gap). */
    async sendNow(ctx: AuthContext, itemId: string) {
      await requireItem(itemId);
      const updated = await repo.updateItem(itemId, ['approved'], {
        sendAfter: new Date(),
        decidedById: ctx.user.id,
        decidedAt: new Date(),
      });
      if (!updated) throw conflict('Balasan ini sedang/sudah dikirim.');
      runner?.wake();
      return itemResponse(itemId);
    },

    /** An approved reply not sent yet goes back to review. */
    async unapprove(ctx: AuthContext, itemId: string) {
      await requireItem(itemId);
      const updated = await repo.updateItem(itemId, ['approved'], {
        status: 'review',
        autoApproved: false,
        draft: (await requireItem(itemId)).item.finalText,
        sendAfter: null,
        decidedById: ctx.user.id,
        decidedAt: new Date(),
      });
      if (!updated) throw conflict('Balasan ini sedang/sudah dikirim.');
      return itemResponse(itemId);
    },

    async getAuto(accountId: string): Promise<AdminAutoResponse> {
      await requireAccount(accountId);
      const profile = await repo.ensureProfile(accountId);
      const [rows, todayCount] = await Promise.all([
        repo.approvalStats(accountId),
        repo.countAutoSince(accountId, startOfDayWib(new Date())),
      ]);
      return {
        settings: toAutoSettings(profile),
        stats: rows.flatMap((row) =>
          row.label && (ADMIN_LABELS as readonly string[]).includes(row.label)
            ? [
                {
                  kind: row.kind,
                  label: row.label as AdminLabel,
                  approved: row.approved,
                  unchanged: row.unchanged,
                },
              ]
            : [],
        ),
        todayCount,
        notesReady: profile.notesSource === 'owner' && profile.notes.trim() !== '',
      };
    },

    async updateAuto(ctx: AuthContext, accountId: string, input: UpdateAdminAutoRequest) {
      await requireAccount(accountId);
      await repo.ensureProfile(accountId);
      await repo.updateProfile(accountId, {
        autoEnabled: input.enabled,
        autoCommentLabels: [...new Set(input.commentLabels)],
        autoDmLabels: [...new Set(input.dmLabels)],
        autoDailyLimit: input.dailyLimit,
        activeStartHour: input.activeStartHour,
        activeEndHour: input.activeEndHour,
      });
      logger.info('Admin Sosmed auto mode updated', { actorId: ctx.user.id, accountId, ...input });
      return this.getAuto(accountId);
    },

    async getSettings(): Promise<AdminSettings> {
      return repo.getSettings();
    },

    async updateSettings(ctx: AuthContext, input: UpdateAdminSettingsRequest) {
      await repo.saveSettings(input);
      logger.info('Admin Sosmed settings updated', { actorId: ctx.user.id, ...input });
      runner?.wake();
      return repo.getSettings();
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
