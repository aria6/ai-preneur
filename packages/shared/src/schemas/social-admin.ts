import { z } from 'zod';

import { socialAccountItemSchema } from './social.js';

/**
 * Admin Sosmed AIgent — replies to the comments and DMs of an account (Instagram).
 *
 * Comments and DMs are pulled automatically (Data Collection), the AI sorts them and
 * drafts replies only for the ones worth answering, the owner approves every reply, and
 * approved replies go out one by one with random gaps — so the account never looks like
 * a bot answering everything at once.
 */

/** Instagram only allows replying to a DM within this window after the person's message. */
export const ADMIN_DM_REPLY_WINDOW_HOURS = 24;
/** Comments/DMs this old when Admin Sosmed is switched on still enter the inbox. */
export const ADMIN_BACKLOG_DAYS = 3;
export const ADMIN_NOTES_MAX = 8_000;
export const ADMIN_REPLY_MAX = 1_000;

export const ADMIN_ITEM_KINDS = ['comment', 'dm'] as const;
export type AdminItemKind = (typeof ADMIN_ITEM_KINDS)[number];

export const ADMIN_ITEM_STATUSES = [
  'pending',
  'drafting',
  'review',
  'needs_owner',
  'not_needed',
  'approved',
  'sending',
  'sent',
  'skipped',
  'failed',
  'expired',
] as const;
export type AdminItemStatus = (typeof ADMIN_ITEM_STATUSES)[number];

export const ADMIN_LABELS = ['lead', 'complaint', 'question', 'praise', 'spam', 'other'] as const;
export type AdminLabel = (typeof ADMIN_LABELS)[number];

/** Tabs of the inbox. */
export const ADMIN_TABS = ['review', 'not_needed', 'scheduled', 'done'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export const ADMIN_TAB_STATUSES: Record<AdminTab, readonly AdminItemStatus[]> = {
  review: ['pending', 'drafting', 'review', 'needs_owner'],
  not_needed: ['not_needed'],
  scheduled: ['approved', 'sending', 'failed'],
  done: ['sent', 'skipped', 'expired'],
};

export const ADMIN_NOTES_STATUSES = ['idle', 'queued', 'running', 'failed'] as const;

const isoDate = z.string();
const nullableIso = isoDate.nullable();

// ---- Settings --------------------------------------------------------------------------

export const adminSettingsSchema = z.object({
  pullMinutes: z.number().int(),
  sendGapMinMinutes: z.number().int(),
  sendGapMaxMinutes: z.number().int(),
});
export type AdminSettings = z.infer<typeof adminSettingsSchema>;

export const updateAdminSettingsRequestSchema = z
  .object({
    pullMinutes: z
      .number({ error: 'Wajib diisi' })
      .int('Harus bilangan bulat')
      .min(5, 'Minimal 5 menit')
      .max(1440, 'Maksimal 1.440 menit (24 jam)'),
    sendGapMinMinutes: z
      .number({ error: 'Wajib diisi' })
      .int('Harus bilangan bulat')
      .min(1, 'Minimal 1 menit')
      .max(120, 'Maksimal 120 menit'),
    sendGapMaxMinutes: z
      .number({ error: 'Wajib diisi' })
      .int('Harus bilangan bulat')
      .min(1, 'Minimal 1 menit')
      .max(240, 'Maksimal 240 menit'),
  })
  .refine((value) => value.sendGapMaxMinutes >= value.sendGapMinMinutes, {
    path: ['sendGapMaxMinutes'],
    message: 'Tidak boleh lebih kecil dari jeda minimal',
  });
export type UpdateAdminSettingsRequest = z.infer<typeof updateAdminSettingsRequestSchema>;

export const adminSettingsResponseSchema = z.object({ settings: adminSettingsSchema });

// ---- Accounts --------------------------------------------------------------------------

export const adminCountsSchema = z.object({
  /** Drafts ready + items needing the owner's answer. */
  review: z.number().int(),
  needsOwner: z.number().int(),
  /** Waiting for / being drafted by the AI. */
  pending: z.number().int(),
  notNeeded: z.number().int(),
  scheduled: z.number().int(),
  failed: z.number().int(),
});
export type AdminCountsDto = z.infer<typeof adminCountsSchema>;

export const adminProfileSchema = z.object({
  enabled: z.boolean(),
  enabledAt: nullableIso,
  notes: z.string(),
  /** `ai` = AI draft not yet saved by the owner. */
  notesSource: z.enum(['ai', 'owner']),
  notesStatus: z.enum(ADMIN_NOTES_STATUSES),
  notesError: z.string().nullable(),
  notesUpdatedAt: nullableIso,
  lastPullAt: nullableIso,
  lastPullError: z.string().nullable(),
});
export type AdminProfileDto = z.infer<typeof adminProfileSchema>;

export const adminAccountSchema = socialAccountItemSchema.extend({
  admin: adminProfileSchema,
  counts: adminCountsSchema,
  /** Why comments/DMs can't be pulled or replies sent (token problem …), else null. */
  blockedReason: z.string().nullable(),
  /** A collection (manual or automatic) is running right now. */
  pulling: z.boolean(),
});
export type AdminAccountDto = z.infer<typeof adminAccountSchema>;

export const adminAccountListResponseSchema = z.object({ items: z.array(adminAccountSchema) });
export const adminAccountResponseSchema = z.object({ account: adminAccountSchema });

export const setAdminEnabledRequestSchema = z.object({ enabled: z.boolean() });
export type SetAdminEnabledRequest = z.infer<typeof setAdminEnabledRequestSchema>;

export const updateAdminNotesRequestSchema = z.object({
  notes: z
    .string()
    .trim()
    .max(ADMIN_NOTES_MAX, `Maksimal ${ADMIN_NOTES_MAX.toLocaleString('id-ID')} karakter`),
});
export type UpdateAdminNotesRequest = z.infer<typeof updateAdminNotesRequestSchema>;

// ---- Mode Otomatis ---------------------------------------------------------------------

/** Labels that may be sent without review. Leads and complaints always need the owner. */
export const ADMIN_AUTO_LABELS = ['praise', 'question', 'other'] as const;
export type AdminAutoLabel = (typeof ADMIN_AUTO_LABELS)[number];

export const ADMIN_TIMEZONE = 'Asia/Jakarta';

export const adminAutoSettingsSchema = z.object({
  enabled: z.boolean(),
  commentLabels: z.array(z.enum(ADMIN_AUTO_LABELS)),
  dmLabels: z.array(z.enum(ADMIN_AUTO_LABELS)),
  dailyLimit: z.number().int(),
  /** WIB hours; replies go out from start up to (not including) end. */
  activeStartHour: z.number().int(),
  activeEndHour: z.number().int(),
});
export type AdminAutoSettings = z.infer<typeof adminAutoSettingsSchema>;

export const updateAdminAutoRequestSchema = z
  .object({
    enabled: z.boolean(),
    commentLabels: z.array(z.enum(ADMIN_AUTO_LABELS)).max(ADMIN_AUTO_LABELS.length),
    dmLabels: z.array(z.enum(ADMIN_AUTO_LABELS)).max(ADMIN_AUTO_LABELS.length),
    dailyLimit: z
      .number({ error: 'Wajib diisi' })
      .int('Harus bilangan bulat')
      .min(1, 'Minimal 1')
      .max(500, 'Maksimal 500'),
    activeStartHour: z.number().int().min(0).max(23),
    activeEndHour: z.number().int().min(1).max(24),
  })
  .refine((value) => value.activeEndHour > value.activeStartHour, {
    path: ['activeEndHour'],
    message: 'Jam selesai harus setelah jam mulai',
  });
export type UpdateAdminAutoRequest = z.infer<typeof updateAdminAutoRequestSchema>;

/** How often the owner approved the AI's draft unchanged, per kind and label. */
export const adminAutoStatSchema = z.object({
  kind: z.enum(['comment', 'dm']),
  label: z.enum(['lead', 'complaint', 'question', 'praise', 'spam', 'other']),
  /** Drafts the owner approved (edited or not). */
  approved: z.number().int(),
  unchanged: z.number().int(),
});
export type AdminAutoStatDto = z.infer<typeof adminAutoStatSchema>;

export const adminAutoResponseSchema = z.object({
  settings: adminAutoSettingsSchema,
  stats: z.array(adminAutoStatSchema),
  /** Automatic replies scheduled today (WIB). */
  todayCount: z.number().int(),
  /** False while the Catatan Akun is empty or still the AI's unsaved draft: nothing is sent automatically. */
  notesReady: z.boolean(),
});
export type AdminAutoResponse = z.infer<typeof adminAutoResponseSchema>;

// ---- Items -----------------------------------------------------------------------------

export const adminPostRefSchema = z.object({
  caption: z.string(),
  permalink: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
});

export const adminItemSchema = z.object({
  id: z.string(),
  kind: z.enum(ADMIN_ITEM_KINDS),
  status: z.enum(ADMIN_ITEM_STATUSES),
  label: z.enum(ADMIN_LABELS).nullable(),
  aiNote: z.string().nullable(),
  /** The AI's own judgement of the draft. */
  confidence: z.enum(['high', 'low']).nullable(),
  /** Scheduled by Mode Otomatis without review. */
  autoApproved: z.boolean(),
  draft: z.string().nullable(),
  finalText: z.string().nullable(),
  /** Who wrote the comment / the DM partner. */
  username: z.string().nullable(),
  /** The comment, or the latest incoming DM message. */
  text: z.string(),
  incomingAt: isoDate,
  /** DMs: after this the reply can no longer be sent. */
  replyDeadline: nullableIso,
  sendAfter: nullableIso,
  sentAt: nullableIso,
  errorMessage: z.string().nullable(),
  post: adminPostRefSchema.nullable(),
});
export type AdminItemDto = z.infer<typeof adminItemSchema>;

export const adminItemPageSchema = z.object({
  items: z.array(adminItemSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
});
export type AdminItemPageDto = z.infer<typeof adminItemPageSchema>;

export const adminItemListQuerySchema = z.object({
  tab: z.enum(ADMIN_TABS).default('review'),
  kind: z.enum(ADMIN_ITEM_KINDS).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export type AdminItemListQuery = z.infer<typeof adminItemListQuerySchema>;

/** A line of the comment thread / DM conversation shown when reviewing. */
export const adminContextLineSchema = z.object({
  username: z.string().nullable(),
  isFromAccount: z.boolean(),
  text: z.string(),
  at: isoDate,
  /** The comment/message being answered. */
  isTarget: z.boolean(),
});
export type AdminContextLineDto = z.infer<typeof adminContextLineSchema>;

export const adminItemDetailResponseSchema = z.object({
  item: adminItemSchema,
  context: z.array(adminContextLineSchema),
});
export type AdminItemDetailResponse = z.infer<typeof adminItemDetailResponseSchema>;

export const approveAdminItemRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Balasan tidak boleh kosong')
    .max(ADMIN_REPLY_MAX, `Maksimal ${ADMIN_REPLY_MAX.toLocaleString('id-ID')} karakter`),
  /** Skip the random gap (testing, urgent replies). */
  sendNow: z.boolean().optional(),
});
export type ApproveAdminItemRequest = z.infer<typeof approveAdminItemRequestSchema>;

export const redraftAdminItemRequestSchema = z.object({
  /** What the next draft should do differently, or the missing answer. Optional. */
  note: z.string().trim().max(1000, 'Maksimal 1.000 karakter').optional(),
});
export type RedraftAdminItemRequest = z.infer<typeof redraftAdminItemRequestSchema>;

export const adminItemResponseSchema = z.object({ item: adminItemSchema });
