import type { Database, SmAdminItemRow, SmAdminProfileRow } from '@ai-preneur/database';
import {
  ADMIN_AUTO_LABELS,
  ADMIN_BACKLOG_DAYS,
  ADMIN_DM_REPLY_WINDOW_HOURS,
  type AdminLabel,
} from '@ai-preneur/shared';

import type { AiSlot } from '../../../core/ai/ai-slot.js';
import { AiError } from '../../../core/ai/llm-runner.js';
import type { Logger } from '../../../core/logger.js';
import type { AdminAi, AdminLine, AdminReplyRequest } from '../ai/admin-ai.js';
import { replyToComment, sendDirectMessage } from '../integrations/instagram-engagement.client.js';
import { isMissingPermission } from '../integrations/instagram-insights.client.js';
import { InstagramApiError, instagramTokenKind } from '../integrations/instagram.client.js';
import { createAdminRepository } from '../repositories/admin.repository.js';
import { createCollectionRepository } from '../repositories/collection.repository.js';
import type { CredentialsCipher } from '../security/credentials-cipher.js';
import { fitActiveHours, nextSendSlot, startOfDayWib } from './admin-schedule.js';
import { messageText } from './admin.service.js';
import { createCollectionService } from './collection.service.js';
import { createInstagramAccess } from './instagram-access.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** Comments/DMs handled by one AI call (one account at a time). */
const AI_BATCH = 8;
const COMMENTS_PER_SYNC = 200;
const RECENT_REPLIES = 12;
const NOTES_SAMPLES = 30;
const STALE_DRAFTING_MS = 15 * MINUTE_MS;
const STALE_SENDING_MS = 5 * MINUTE_MS;
const RETRY_AFTER_MS = 5 * MINUTE_MS;
/** After a failed AI call the drafts wait this long (no hammering a broken CLI). */
const AI_BACKOFF_MS = 5 * MINUTE_MS;
const STALE_SENDING_MESSAGE =
  'Pengiriman terputus (server berhenti) sehingga tidak pasti apakah balasan sudah masuk ke Instagram. Cek di Instagram, lalu kirim ulang atau lewati.';

const PRIORITY: Record<AdminLabel, number> = {
  lead: 30,
  complaint: 25,
  question: 20,
  other: 10,
  praise: 5,
  spam: 0,
};

/**
 * A failed send → the message the owner sees. Instagram's own text is always kept: error
 * 10/200 on a DM is not only a missing permission (also the app's access level, the
 * Facebook Page link or the 24-hour window), so guessing alone would mislead.
 */
function sendFailure(error: unknown, accessToken: string, kind: 'comment' | 'dm'): string {
  const raw = error instanceof Error ? error.message : 'Kesalahan tak terduga.';
  const code =
    error instanceof InstagramApiError && error.code !== null ? ` [kode ${error.code}]` : '';
  const instagram = `${raw}${code}.`;
  const unified = instagramTokenKind(accessToken) === 'unified_login';
  if (kind === 'comment') {
    return isMissingPermission(error)
      ? `${instagram} Cek izin ${unified ? 'instagram_manage_comments' : 'instagram_business_manage_comments'} di token akun ini.`
      : instagram;
  }
  const causes = [
    `izin ${unified ? 'instagram_manage_messages' : 'instagram_business_manage_messages'} di token`,
    '"Izinkan akses ke pesan" (connected tools) di setelan pesan Instagram',
    'app Meta masih mode Development/akses Standard: hanya bisa membalas akun yang punya peran di app',
    ...(unified ? ['akun Instagram terhubung ke Facebook Page'] : []),
  ];
  return `${instagram} Kemungkinan penyebab: ${causes.join('; ')}.`;
}

export interface AdminRunner {
  start(): void;
  /** Runs the loop now (after a decision) instead of waiting for the interval. */
  wake(): void;
  /** Pulls the account's comments/DMs now (in the background). */
  pullNow(accountId: string): void;
  isPulling(accountId: string): boolean;
  stop(): Promise<void>;
}

/**
 * Admin Sosmed AIgent in the background, in the API process:
 * 1. pulls the comments/DMs of enabled accounts every N minutes (Data Collection);
 * 2. turns new, unanswered ones into inbox items;
 * 3. lets the AI sort and draft them (shared AI slot, one batch at a time);
 * 4. sends approved replies at their (randomly spaced) time, one by one.
 */
export function createAdminRunner(deps: {
  db: Database;
  logger: Logger;
  cipher: CredentialsCipher;
  ai: AdminAi;
  slot: AiSlot;
  intervalMs: number;
  /** Campaign/project context of an account (from Project Manager HQ), or null. */
  contextFor: (accountId: string) => Promise<string | null>;
}): AdminRunner {
  const { db, logger, ai, slot, intervalMs, contextFor } = deps;
  const repo = createAdminRepository(db);
  const collectionRepo = createCollectionRepository(db);
  const collection = createCollectionService(deps);
  const access = createInstagramAccess(deps);

  let stopped = true;
  let timer: NodeJS.Timeout | undefined;
  let pulling = new Set<string>();
  let pullLoop: Promise<void> | null = null;
  let sendLoop: Promise<void> | null = null;
  let aiLoop: Promise<void> | null = null;
  let aiController: AbortController | null = null;
  let aiBackoffUntil = 0;

  // ---- 1 + 2. Pull and inbox ---------------------------------------------------------

  async function pull(accountId: string): Promise<void> {
    if (pulling.has(accountId)) return;
    pulling.add(accountId);
    try {
      await repo.updateProfile(accountId, { lastPullAt: new Date() });
      const result = await collection.collectNow(accountId);
      if (result === null) return; // a manual collection is running; synced afterwards
      await repo.updateProfile(accountId, { lastPullError: result.errorMessage });
      await syncInbox(accountId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await repo
        .updateProfile(accountId, { lastPullError: message.slice(0, 1000) })
        .catch(() => undefined);
      logger.warn('Admin Sosmed pull failed', { accountId, message });
    } finally {
      pulling.delete(accountId);
    }
  }

  /** New unanswered comments and DMs since the last sync → inbox items. */
  async function syncInbox(accountId: string): Promise<void> {
    const profile = await repo.findProfile(accountId);
    const source = await collectionRepo.findSource(accountId);
    if (!profile?.enabled || !profile.enabledAt || !source?.lastSucceededAt) return;
    const now = Date.now();
    const since = new Date(profile.enabledAt.getTime() - ADMIN_BACKLOG_DAYS * DAY_MS);

    const comments = await repo.unansweredComments(source.id, since, COMMENTS_PER_SYNC);
    const addedComments = await repo.insertItems(
      comments.map(({ comment }) => ({
        accountId,
        sourceId: source.id,
        kind: 'comment' as const,
        commentId: comment.id,
        conversationId: null,
        triggerMessageId: null,
        incomingAt: comment.commentedAt,
      })),
    );

    const dmSince = new Date(
      Math.max(since.getTime(), now - ADMIN_DM_REPLY_WINDOW_HOURS * HOUR_MS),
    );
    let addedDms = 0;
    for (const { conversationId, message } of await repo.conversationsAwaitingReply(
      source.id,
      dmSince,
    )) {
      const open = await repo.findOpenDmItem(conversationId);
      if (open) {
        if (open.triggerMessageId !== message.id && open.status !== 'sending') {
          await repo.reopenDmItem(open.id, message);
        }
        continue;
      }
      if (await repo.hasItemForMessage(message.id)) continue; // answered/skipped already
      addedDms += await repo.insertItems([
        {
          accountId,
          sourceId: source.id,
          kind: 'dm',
          commentId: null,
          conversationId,
          triggerMessageId: message.id,
          incomingAt: message.sentAt,
        },
      ]);
    }
    await repo.updateProfile(accountId, { inboxSyncedAt: source.lastSucceededAt });
    if (addedComments + addedDms > 0) {
      logger.info('Admin Sosmed inbox updated', { accountId, addedComments, addedDms });
    }
  }

  async function runPulls(): Promise<void> {
    const settings = await repo.getSettings();
    const due = Date.now() - settings.pullMinutes * MINUTE_MS;
    for (const profile of await repo.listEnabledProfiles()) {
      if (stopped) return;
      if (!profile.lastPullAt || profile.lastPullAt.getTime() <= due) {
        await pull(profile.accountId);
        continue;
      }
      // A manual "Perbarui data" (Data Collection) brought new data in.
      const source = await collectionRepo.findSource(profile.accountId);
      if (
        source?.lastSucceededAt &&
        (!profile.inboxSyncedAt || source.lastSucceededAt > profile.inboxSyncedAt)
      ) {
        await syncInbox(profile.accountId);
      }
    }
  }

  // ---- 3. AI ------------------------------------------------------------------------

  async function draftNotes(): Promise<boolean> {
    const profile = await repo.claimNotesJob();
    if (!profile) return false;
    try {
      const { account } = await access.load(profile.accountId);
      const source = await collectionRepo.findSource(profile.accountId);
      const { notes } = await ai.notes(
        {
          accountUsername: account.username,
          context: await contextFor(profile.accountId),
          current: profile.notes,
          samples: source ? await repo.audienceSamples(source.id, NOTES_SAMPLES) : [],
        },
        aiController!.signal,
      );
      await repo.updateProfile(profile.accountId, {
        notes,
        notesSource: 'ai',
        notesStatus: 'idle',
        notesError: null,
        notesUpdatedAt: new Date(),
      });
    } catch (error) {
      if (error instanceof AiError && error.aborted) {
        await repo.updateProfile(profile.accountId, { notesStatus: 'queued' });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Kesalahan tak terduga.';
      await repo.updateProfile(profile.accountId, {
        notesStatus: 'failed',
        notesError: message.slice(0, 1000),
      });
      logger.warn('Admin Sosmed notes draft failed', { accountId: profile.accountId, message });
    }
    return true;
  }

  async function draftReplies(): Promise<boolean> {
    const claimed = await repo.claimPending(AI_BATCH);
    if (claimed.length === 0) return false;
    const accountId = claimed[0]!.accountId;
    const ids = claimed.map((item) => item.id);
    try {
      const rows = await repo.findItems(ids);
      const profile = await repo.findProfile(accountId);
      const { account } = await access.load(accountId);
      const requests: Array<AdminReplyRequest & { item: SmAdminItemRow }> = [];
      for (const [index, row] of rows.entries()) {
        const ref = `R${index + 1}`;
        if (row.comment) {
          const thread = await repo.commentThread(row.item.sourceId, row.comment);
          const history: AdminLine[] = thread
            .filter((line) => line.commentedAt < row.comment!.commentedAt)
            .map((line) => ({
              who: line.isFromAccount ? 'akun ini' : `@${line.username ?? 'seseorang'}`,
              text: line.text,
              at: line.commentedAt.toISOString().slice(0, 16),
            }));
          requests.push({
            item: row.item,
            ref,
            kind: 'comment',
            username: row.comment.username,
            text: row.comment.text,
            postCaption: row.post?.caption ?? null,
            history,
            mention: row.comment.parentExternalId !== null,
            ownerNote: row.item.redraftNote,
          });
        } else if (row.item.conversationId) {
          const messages = await repo.conversationMessages(row.item.conversationId);
          // The person's messages after the account's last one are answered together.
          const lastOwn = messages.findLastIndex((message) => message.isFromAccount);
          const incoming = messages.slice(lastOwn + 1);
          requests.push({
            item: row.item,
            ref,
            kind: 'dm',
            username: row.conversation?.participantUsername ?? null,
            text: incoming.map(messageText).join('\n') || '(pesan tanpa teks)',
            postCaption: null,
            history: messages.slice(Math.max(0, lastOwn - 9), lastOwn + 1).map((message) => ({
              who: message.isFromAccount ? 'akun ini' : `@${message.senderUsername ?? 'dia'}`,
              text: messageText(message),
              at: message.sentAt.toISOString().slice(0, 16),
            })),
            mention: false,
            ownerNote: row.item.redraftNote,
          });
        }
      }
      if (requests.length === 0) {
        await repo.releaseDrafting(ids);
        return true;
      }
      const { results } = await ai.replies(
        {
          accountUsername: account.username,
          notes: profile?.notes ?? '',
          context: await contextFor(accountId),
          recentReplies: await repo.recentReplies(accountId, RECENT_REPLIES),
          items: requests.map(({ item: _item, ...request }) => request),
        },
        aiController!.signal,
      );
      for (const request of requests) {
        const result = results.get(request.ref);
        if (!result) continue;
        const status =
          result.decision === 'not_needed'
            ? 'not_needed'
            : result.decision === 'needs_owner'
              ? 'needs_owner'
              : 'review';
        const saved = await repo.saveDraft(request.item.id, {
          status,
          label: result.label,
          priority: PRIORITY[result.label] + (status === 'needs_owner' ? 5 : 0),
          aiNote: result.note,
          confidence: result.confidence,
          draft: result.draft,
          draftedAt: new Date(),
        });
        if (saved && status === 'review' && profile) {
          await autoApprove(request.item, profile, result.label, result.confidence, result.draft);
        }
      }
    } catch (error) {
      await repo.releaseDrafting(ids);
      if (error instanceof AiError && error.aborted) return true;
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('Admin Sosmed drafts failed', { accountId, message });
      aiBackoffUntil = Date.now() + AI_BACKOFF_MS;
      return false;
    }
    return true;
  }

  /**
   * Mode Otomatis: a confident draft of an allowed label is scheduled without review —
   * within the active hours, the random gaps and the daily limit. Leads and complaints are
   * not in ADMIN_AUTO_LABELS, so they always wait for the owner.
   */
  async function autoApprove(
    item: SmAdminItemRow,
    profile: SmAdminProfileRow,
    label: AdminLabel,
    confidence: 'high' | 'low',
    draft: string | null,
  ): Promise<void> {
    if (!profile.autoEnabled || confidence !== 'high' || !draft || item.redraftNote) return;
    // The AI only answers alone once the owner has saved the Catatan Akun.
    if (profile.notesSource !== 'owner' || !profile.notes.trim()) return;
    const allowed = item.kind === 'dm' ? profile.autoDmLabels : profile.autoCommentLabels;
    if (!(ADMIN_AUTO_LABELS as readonly string[]).includes(label) || !allowed.includes(label)) {
      return;
    }
    const now = new Date();
    if ((await repo.countAutoSince(item.accountId, startOfDayWib(now))) >= profile.autoDailyLimit) {
      return;
    }
    const settings = await repo.getSettings();
    const sendAfter = fitActiveHours(
      await nextSendSlot(repo, item.accountId, settings, now.getTime()),
      profile.activeStartHour,
      profile.activeEndHour,
    );
    // A DM held for the morning may miss its 24-hour window: then the owner decides.
    if (
      item.kind === 'dm' &&
      sendAfter.getTime() >= item.incomingAt.getTime() + ADMIN_DM_REPLY_WINDOW_HOURS * HOUR_MS
    ) {
      return;
    }
    const updated = await repo.updateItem(item.id, ['review'], {
      status: 'approved',
      autoApproved: true,
      finalText: draft,
      sendAfter,
      decidedById: null,
      decidedAt: now,
    });
    if (updated) logger.info('Admin Sosmed reply scheduled automatically', { itemId: item.id });
  }

  async function runAi(): Promise<void> {
    for (;;) {
      if (stopped || Date.now() < aiBackoffUntil) return;
      const release = slot.tryAcquire('admin-sosmed');
      if (!release) return; // another AI job runs; next round
      aiController = new AbortController();
      try {
        slot.describe(release, 'Admin Sosmed: menyusun draf balasan');
        const worked = (await draftNotes()) || (await draftReplies());
        if (!worked) return;
      } finally {
        aiController = null;
        release();
      }
    }
  }

  // ---- 4. Sending -------------------------------------------------------------------

  async function sendOne(item: SmAdminItemRow): Promise<void> {
    const row = await repo.findItem(item.id);
    const text = item.finalText?.trim();
    if (!row || !text) {
      await repo.updateItem(item.id, ['sending'], {
        status: 'failed',
        errorMessage: 'Teks balasan kosong.',
      });
      return;
    }
    if (
      item.kind === 'dm' &&
      item.incomingAt.getTime() + ADMIN_DM_REPLY_WINDOW_HOURS * HOUR_MS <= Date.now()
    ) {
      await repo.updateItem(item.id, ['sending'], { status: 'expired' });
      return;
    }
    let accessToken = '';
    try {
      const instagram = await access.load(item.accountId);
      accessToken = instagram.accessToken;
      let replyId: string;
      if (row.comment) {
        const target = row.comment.parentExternalId ?? row.comment.externalCommentId;
        replyId = await replyToComment(accessToken, target, text);
      } else {
        // The sender of the message being answered is the surest recipient; the
        // conversation's participant list can name the account itself.
        const recipient =
          row.message && !row.message.isFromAccount && row.message.senderExternalId
            ? row.message.senderExternalId
            : row.conversation?.participantExternalId;
        if (!recipient) throw new Error('Penerima DM tidak diketahui.');
        replyId = await sendDirectMessage(
          accessToken,
          instagram.account.externalAccountId,
          recipient,
          text,
        );
      }
      await repo.updateItem(item.id, ['sending'], {
        status: 'sent',
        sentAt: new Date(),
        externalReplyId: replyId.slice(0, 300),
        errorMessage: null,
      });
      logger.info('Admin Sosmed reply sent', { itemId: item.id, kind: item.kind });
    } catch (error) {
      const retryable = error instanceof InstagramApiError && error.retryable;
      const message = sendFailure(error, accessToken, item.kind).slice(0, 1000);
      // A network hiccup gets one more try a bit later; everything else waits for the owner.
      if (retryable && !item.errorMessage) {
        await repo.updateItem(item.id, ['sending'], {
          status: 'approved',
          sendAfter: new Date(Date.now() + RETRY_AFTER_MS),
          errorMessage: message,
        });
      } else {
        await repo.updateItem(item.id, ['sending'], { status: 'failed', errorMessage: message });
      }
      logger.warn('Admin Sosmed reply failed', { itemId: item.id, message });
    }
  }

  async function runSends(): Promise<void> {
    await repo.failStaleSending(new Date(Date.now() - STALE_SENDING_MS), STALE_SENDING_MESSAGE);
    for (;;) {
      if (stopped) return;
      const item = await repo.claimDue(new Date());
      if (!item) return;
      await sendOne(item);
    }
  }

  // ---- Loop -------------------------------------------------------------------------

  /** Starts a loop unless the previous one still runs; errors are logged, never thrown. */
  function launch(current: Promise<void> | null, run: () => Promise<void>, name: string) {
    if (current) return current;
    return run().catch((error: unknown) => logger.error(`Admin Sosmed ${name} failed`, { error }));
  }

  function tick(): void {
    if (stopped) return;
    void (async () => {
      await repo.expireDms(new Date(Date.now() - ADMIN_DM_REPLY_WINDOW_HOURS * HOUR_MS));
      await repo.requeueStaleDrafting(new Date(Date.now() - STALE_DRAFTING_MS));
    })().catch((error: unknown) => logger.error('Admin Sosmed housekeeping failed', { error }));
    sendLoop = launch(sendLoop, runSends, 'send').finally(() => (sendLoop = null));
    pullLoop = launch(pullLoop, runPulls, 'pull').finally(() => (pullLoop = null));
    aiLoop = launch(aiLoop, runAi, 'AI').finally(() => (aiLoop = null));
  }

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      pulling = new Set();
      void repo
        .requeueRunningNotes()
        .catch((error: unknown) => logger.error('Admin Sosmed notes recovery failed', { error }));
      timer = setInterval(tick, intervalMs);
      timer.unref();
      logger.info('Admin Sosmed runner started', { intervalMs });
      tick();
    },
    wake() {
      tick();
    },
    pullNow(accountId) {
      if (stopped) return;
      void pull(accountId);
    },
    isPulling(accountId) {
      return pulling.has(accountId);
    },
    async stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      aiController?.abort();
      await Promise.all([pullLoop, sendLoop, aiLoop]);
    },
  };
}
