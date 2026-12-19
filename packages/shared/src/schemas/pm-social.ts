import { z } from 'zod';

import {
  PM_DOCUMENT_STATUSES,
  PM_JOB_KINDS,
  PM_TASK_STATUSES,
  PM_PROJECT_STATUSES,
  pmActiveJobSchema,
  pmMandateSchema,
  pmSourceSchema,
  pmSuccessCriterionSchema,
} from './project-manager.js';
import {
  SM_BACKDROPS,
  SM_TEMPLATES,
  SM_VISUAL_STYLES,
  smThemeSchema,
  smVideoRecipeSchema,
  smVoiceSettingsSchema,
} from './sm-video.js';

/**
 * Social Media Manager AIgent — the social media department of Project Manager HQ.
 * A mandate from HQ becomes a campaign: account + language + start date → the AI
 * researches and drafts the strategy and the content calendar (topic of every content
 * piece) → the owner approves it once (Inbox Keputusan) → production follows the
 * calendar (Creator, review, Publisher — later steps of phase 2).
 */

// ---- Options -------------------------------------------------------------------------

export const SM_LANGUAGES = ['id', 'en'] as const;
export type SmLanguage = (typeof SM_LANGUAGES)[number];
export const SM_LANGUAGE_LABELS: Record<SmLanguage, string> = {
  id: 'Indonesia',
  en: 'Inggris',
};

export const SM_CAMPAIGN_STATUSES = [
  'strategy_drafting',
  'strategy_review',
  'waiting_account',
  'running',
  'completed',
  'cancelled',
] as const;
export type SmCampaignStatus = (typeof SM_CAMPAIGN_STATUSES)[number];
export const SM_CAMPAIGN_STATUS_LABELS: Record<SmCampaignStatus, string> = {
  strategy_drafting: 'Strategi disusun AI',
  strategy_review: 'Review strategi',
  waiting_account: 'Menunggu akun',
  running: 'Berjalan',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};
/** Statuses of a campaign that is still going (it holds its account, if any). */
export const SM_ACTIVE_CAMPAIGN_STATUSES: readonly SmCampaignStatus[] = [
  'strategy_drafting',
  'strategy_review',
  'waiting_account',
  'running',
];

export const SM_CONTENT_STATUSES = [
  'planned',
  'scripting',
  'rendering',
  'review',
  'approved',
  'publishing',
  'published',
  'postponed',
  'failed',
  'cancelled',
] as const;
export type SmContentStatus = (typeof SM_CONTENT_STATUSES)[number];
export const SM_CONTENT_STATUS_LABELS: Record<SmContentStatus, string> = {
  planned: 'Terjadwal',
  scripting: 'Naskah ditulis',
  rendering: 'Video dibuat',
  review: 'Perlu ditinjau',
  approved: 'Disetujui',
  publishing: 'Sedang diunggah',
  published: 'Tayang',
  postponed: 'Ditunda',
  failed: 'Gagal',
  cancelled: 'Dibatalkan',
};

/** Production starts this many days before a content's time (rolling weekly). */
export const SM_PRODUCTION_LEAD_DAYS = 8;
/** Review reminder in the Inbox this many days before the time. */
export const SM_REVIEW_REMINDER_DAYS = 3;
/** Not approved this many minutes before the time → postponed, never posted. */
export const SM_REVIEW_DEADLINE_MINUTES = 30;

export const SM_CAMPAIGN_MAX_DAYS = 90;
export const SM_CONTENTS_MAX = 60;
export const SM_PILLARS_MAX = 6;

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} maksimal ${max} karakter`);
const requiredText = (max: number, label: string) =>
  text(max, label).min(1, `${label} wajib diisi`);

const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal harus berformat YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Tanggal tidak valid');

// ---- Strategy & calendar (AI document, owner-editable) --------------------------------

export const smPillarSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{1,30}$/, 'Kode pilar hanya huruf kecil, angka, dan tanda minus'),
  name: requiredText(100, 'Nama pilar'),
  description: text(500, 'Penjelasan pilar'),
});
export type SmPillar = z.infer<typeof smPillarSchema>;

export const smCalendarItemSchema = z.object({
  /** K1, K2 … */
  ref: z.string().regex(/^K\d{1,3}$/, 'Kode konten tidak valid'),
  /** Day of the campaign, 1 = start date. */
  day: z
    .number({ error: 'Hari harus berupa angka' })
    .int('Hari harus bilangan bulat')
    .min(1, 'Hari minimal 1')
    .max(SM_CAMPAIGN_MAX_DAYS, `Hari maksimal ${SM_CAMPAIGN_MAX_DAYS}`),
  /** Posting time, Asia/Jakarta. */
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Jam harus berformat HH:MM'),
  pillar: z.string(),
  /** For the owner: the topic. */
  title: requiredText(200, 'Topik'),
  /** For the owner: what the viewer gets / why this piece. */
  summary: requiredText(1_000, 'Penjelasan konten'),
  /** For the Creator AI (technical, may be in the campaign language). */
  brief: text(2_000, 'Brief untuk AI'),
  template: z.enum(SM_TEMPLATES, { error: 'Gaya video tidak dikenal' }),
});
export type SmCalendarItem = z.infer<typeof smCalendarItemSchema>;

export const smStrategyContentSchema = z
  .object({
    /** The campaign direction, flowing explanation for the owner. */
    summary: requiredText(3_000, 'Arah campaign'),
    audience: requiredText(1_500, 'Target penonton'),
    /** Key research findings that shaped the plan. */
    research: z.array(requiredText(600, 'Temuan riset')).max(10, 'Maksimal 10 temuan'),
    pillars: z
      .array(smPillarSchema)
      .min(1, 'Minimal 1 pilar konten')
      .max(SM_PILLARS_MAX, `Maksimal ${SM_PILLARS_MAX} pilar`),
    /** How often and when, e.g. "4 Reels per minggu, malam hari". */
    cadence: requiredText(500, 'Ritme posting'),
    contents: z
      .array(smCalendarItemSchema)
      .min(1, 'Minimal 1 konten')
      .max(SM_CONTENTS_MAX, `Maksimal ${SM_CONTENTS_MAX} konten`),
    kpis: z.array(pmSuccessCriterionSchema).max(8, 'Maksimal 8 ukuran sukses'),
    sources: z.array(pmSourceSchema).max(20),
  })
  .superRefine((value, ctx) => {
    const keys = new Set<string>();
    value.pillars.forEach((pillar, index) => {
      if (keys.has(pillar.key))
        ctx.addIssue({
          code: 'custom',
          path: ['pillars', index, 'key'],
          message: 'Kode pilar tidak boleh kembar',
        });
      keys.add(pillar.key);
    });
    const refs = new Set<string>();
    value.contents.forEach((item, index) => {
      if (refs.has(item.ref))
        ctx.addIssue({
          code: 'custom',
          path: ['contents', index, 'ref'],
          message: 'Kode konten tidak boleh kembar',
        });
      refs.add(item.ref);
      if (!keys.has(item.pillar))
        ctx.addIssue({
          code: 'custom',
          path: ['contents', index, 'pillar'],
          message: 'Pilih pilar yang ada',
        });
    });
  });
export type SmStrategyContent = z.infer<typeof smStrategyContentSchema>;

// ---- Requests ------------------------------------------------------------------------

export const startSmCampaignRequestSchema = z.object({
  /** Optional: the account can be attached later; production waits for it. */
  accountId: z.uuid('Pilih akun dari daftar').nullable().optional(),
  language: z.enum(SM_LANGUAGES, { error: 'Bahasa tidak dikenal' }),
  startDate: isoDay,
});
export type StartSmCampaignRequest = z.input<typeof startSmCampaignRequestSchema>;

/**
 * Attach (or change, before production) the campaign's account. `startDate` moves day 1
 * of the calendar — every planned content shifts with it.
 */
export const attachSmAccountRequestSchema = z.object({
  accountId: z.uuid('Pilih akun dari daftar'),
  startDate: isoDay.optional(),
});
export type AttachSmAccountRequest = z.input<typeof attachSmAccountRequestSchema>;

export const approveSmStrategyRequestSchema = z.object({
  /** Present when the owner changed the strategy before approving. */
  content: smStrategyContentSchema.optional(),
});
export type ApproveSmStrategyRequest = z.input<typeof approveSmStrategyRequestSchema>;

// ---- DTOs ----------------------------------------------------------------------------

const isoDate = z.string();

export const smCampaignSchema = z.object({
  id: z.string(),
  status: z.enum(SM_CAMPAIGN_STATUSES),
  accountId: z.string().nullable(),
  accountUsername: z.string().nullable(),
  language: z.enum(SM_LANGUAGES),
  startDate: z.string(),
  /** Narration voice in use (the language's default when not chosen). */
  voice: z.string(),
  voiceRate: z.number().int(),
  voicePitch: z.number().int(),
  /** Theme of the videos: a built-in palette key or `tema:<id>`. */
  theme: z.string(),
  /** The owner saved the theme (the AI no longer changes it). */
  themeByOwner: z.boolean(),
  /** The Desainer Tema's latest pick and why (applied automatically unless themeByOwner). */
  themeSuggestion: z.object({ theme: z.string(), reason: z.string() }).nullable(),
  /** Backsound + sound effects on. */
  music: z.boolean(),
  /** Background motif the owner chose; null = the theme's suggestion. */
  backdrop: z.enum(SM_BACKDROPS).nullable(),
  createdAt: isoDate,
  completedAt: isoDate.nullable(),
});
export type SmCampaignDto = z.infer<typeof smCampaignSchema>;

export const smStrategySchema = z.object({
  id: z.string(),
  version: z.number().int(),
  status: z.enum(PM_DOCUMENT_STATUSES),
  source: z.enum(['ai', 'edited']),
  revisionNote: z.string().nullable(),
  createdAt: isoDate,
  decidedAt: isoDate.nullable(),
  content: smStrategyContentSchema,
});
export type SmStrategyDto = z.infer<typeof smStrategySchema>;

export const SM_RENDER_STATUSES = [
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
] as const;
export type SmRenderStatus = (typeof SM_RENDER_STATUSES)[number];

/** A rendered (or rendering) video; files are streamed from /renders/:id/video|thumbnail. */
export const smRenderSchema = z.object({
  id: z.string(),
  kind: z.enum(['sample', 'content']),
  template: z.enum(SM_TEMPLATES),
  visualStyle: z.enum(SM_VISUAL_STYLES),
  status: z.enum(SM_RENDER_STATUSES),
  progress: z.number().int(),
  /** Renders queued before this one (0 = next / running). */
  queuePosition: z.number().int().nullable(),
  durationSec: z.number().int().nullable(),
  sizeBytes: z.number().int().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: isoDate,
  finishedAt: isoDate.nullable(),
});
export type SmRenderDto = z.infer<typeof smRenderSchema>;

export const smContentSchema = z.object({
  id: z.string(),
  ref: z.string(),
  scheduledAt: isoDate,
  pillar: z.string(),
  title: z.string(),
  summary: z.string(),
  brief: z.string(),
  template: z.enum(SM_TEMPLATES),
  ownerEdited: z.boolean(),
  status: z.enum(SM_CONTENT_STATUSES),
  /** The Creator's script (null until written). */
  recipe: smVideoRecipeSchema.nullable(),
  revisionNote: z.string().nullable(),
  /** "Produksi sekarang" was used: rendered right away. */
  rushRequested: z.boolean(),
  /** The latest video render of this content. */
  render: smRenderSchema.nullable(),
  /** Why it was postponed or failed. */
  errorMessage: z.string().nullable(),
  approvedAt: isoDate.nullable(),
  publishedAt: isoDate.nullable(),
  externalUrl: z.string().nullable(),
  /** The video file was removed after posting (retention). */
  mediaDeleted: z.boolean(),
});
export type SmContentDto = z.infer<typeof smContentSchema>;

// ---- Content review (owner) ---------------------------------------------------------

/** Approve, optionally with an edited caption / hashtags (no new render needed). */
export const smApproveContentRequestSchema = z.object({
  caption: smVideoRecipeSchema.shape.caption.optional(),
  hashtags: smVideoRecipeSchema.shape.hashtags.optional(),
});
export type SmApproveContentRequest = z.input<typeof smApproveContentRequestSchema>;

/** Owner-edited script: the video is rendered again and reviewed again. */
export const smEditRecipeRequestSchema = z.object({ recipe: smVideoRecipeSchema });
export type SmEditRecipeRequest = z.input<typeof smEditRecipeRequestSchema>;

export const smReviseContentRequestSchema = z.object({
  note: requiredText(2_000, 'Catatan revisi'),
});

/** "Tulis ulang adegan": the Sutradara Adegan writes one screen's scene again. */
export const smRewriteSceneRequestSchema = z.object({
  /** Screen in video order (0 = hook, last = CTA). */
  screen: z.number().int().min(0).max(8),
  note: z.string().trim().max(600, 'Catatan maksimal 600 karakter').default(''),
});
export type SmRewriteSceneRequest = z.infer<typeof smRewriteSceneRequestSchema>;

export const smRescheduleContentRequestSchema = z.object({
  scheduledAt: z.iso.datetime({ offset: true, error: 'Waktu tayang tidak valid' }),
});
export type SmRescheduleContentRequest = z.input<typeof smRescheduleContentRequestSchema>;

// ---- Weekly evaluation ---------------------------------------------------------------

/** Comment/DM labels of Admin Sosmed, in display order. */
export const SM_AUDIENCE_LABELS = [
  'question',
  'praise',
  'complaint',
  'lead',
  'spam',
  'other',
] as const;
export type SmAudienceLabel = (typeof SM_AUDIENCE_LABELS)[number];
export const SM_AUDIENCE_LABEL_NAMES: Record<SmAudienceLabel, string> = {
  question: 'Pertanyaan',
  praise: 'Pujian',
  complaint: 'Keluhan',
  lead: 'Calon pembeli',
  spam: 'Spam',
  other: 'Lainnya',
};

export const smAudienceSummarySchema = z.object({
  /** Admin Sosmed was on for the account during the period. */
  enabled: z.boolean(),
  comments: z.number().int(),
  dms: z.number().int(),
  byLabel: z.record(z.enum(SM_AUDIENCE_LABELS), z.number().int()),
  /** Replies sent. */
  /** Not sorted by the AI yet (not in byLabel). */
  unsorted: z.number().int().default(0),
  replied: z.number().int(),
  /** Still waiting for the owner (review / needs answer / failed). */
  waiting: z.number().int(),
  /** What the audience asks or complains about most (AI, no names). */
  highlights: z.array(z.string()),
});
export type SmAudienceSummary = z.infer<typeof smAudienceSummarySchema>;

export const smEvaluationContentSchema = z.object({
  week: z.number().int(),
  /** The last one: the department's final report to HQ. */
  final: z.boolean(),
  periodStart: z.string(),
  periodEnd: z.string(),
  /** For the owner, flowing explanation. */
  summary: z.string(),
  posts: z.array(
    z.object({
      ref: z.string(),
      title: z.string(),
      url: z.string().nullable(),
      views: z.number().nullable(),
      reach: z.number().nullable(),
      likes: z.number().nullable(),
      comments: z.number().nullable(),
      shares: z.number().nullable(),
      saved: z.number().nullable(),
    }),
  ),
  /** What worked / did not, one sentence each. */
  learnings: z.array(z.string()),
  /** Applied to the next weeks' scripts by the Creator. */
  recommendations: z.array(z.string()),
  kpis: z.array(
    z.object({
      metric: z.string(),
      target: z.string(),
      actual: z.string(),
      status: z.enum(['met', 'not_met', 'unclear']),
    }),
  ),
  /**
   * Suara audiens: comments/DMs of the period as seen by Admin Sosmed (counts + the
   * AI's themes). Missing on evaluations made before this existed.
   */
  audience: smAudienceSummarySchema.nullable().optional(),
});
export type SmEvaluationContent = z.infer<typeof smEvaluationContentSchema>;

export const smEvaluationSchema = z.object({
  id: z.string(),
  content: smEvaluationContentSchema,
  createdAt: isoDate,
});
export type SmEvaluationDto = z.infer<typeof smEvaluationSchema>;

export const smSampleRequestSchema = z.object({
  template: z.enum(SM_TEMPLATES, { error: 'Gaya video tidak dikenal' }),
  visualStyle: z.enum(SM_VISUAL_STYLES, { error: 'Gaya visual tidak dikenal' }).default('teks'),
});
export type SmSampleRequest = z.infer<typeof smSampleRequestSchema>;

export const smVoicePreviewRequestSchema = smVoiceSettingsSchema.extend({
  language: z.enum(SM_LANGUAGES),
});
export type SmVoicePreviewRequest = z.infer<typeof smVoicePreviewRequestSchema>;

export const smProjectRefSchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  status: z.enum(PM_PROJECT_STATUSES),
  durationDays: z.number().int().nullable(),
});
export type SmProjectRefDto = z.infer<typeof smProjectRefSchema>;

/** Content progress of a campaign, for the Manager list. */
export const smContentStatsSchema = z.object({
  /** Contents in the calendar (cancelled ones not counted). */
  total: z.number().int(),
  published: z.number().int(),
  /** Videos waiting for the owner's review. */
  review: z.number().int(),
  /** The next content still to go out. */
  next: z.object({ ref: z.string(), at: isoDate }).nullable(),
});
export type SmContentStatsDto = z.infer<typeof smContentStatsSchema>;

export const smMandateItemSchema = z.object({
  mandate: pmMandateSchema,
  project: smProjectRefSchema,
  campaign: smCampaignSchema.nullable(),
  openDecisions: z.number().int(),
  /** Null without a calendar. */
  contentStats: smContentStatsSchema.nullable(),
});
export type SmMandateItemDto = z.infer<typeof smMandateItemSchema>;

export const smMandateListResponseSchema = z.object({ items: z.array(smMandateItemSchema) });
export type SmMandateListResponse = z.infer<typeof smMandateListResponseSchema>;

/** Admin Sosmed on the campaign's account, for the Manager page. */
export const smAdminStatusSchema = z.object({
  accountId: z.string(),
  enabled: z.boolean(),
  /** Mode Otomatis (praise replies without review). */
  autoEnabled: z.boolean(),
  /** Drafts waiting for the owner (review + needs an answer). */
  waiting: z.number().int(),
  failed: z.number().int(),
  /** The latest pull from Instagram failed: its message. */
  lastPullError: z.string().nullable(),
});
export type SmAdminStatusDto = z.infer<typeof smAdminStatusSchema>;

export const smMandateDetailResponseSchema = smMandateItemSchema.extend({
  /** Newest version first. */
  strategies: z.array(smStrategySchema),
  contents: z.array(smContentSchema),
  activeJob: pmActiveJobSchema.nullable(),
  /** Latest sample videos (one per template and visual style), newest first. */
  samples: z.array(smRenderSchema),
  /** AI themes (this campaign's first). */
  themes: z.array(smThemeSchema),
  /** The AI Designer is making themes for this project (queued/running), or its last failure. */
  themeJob: z
    .object({ status: z.enum(['queued', 'running', 'failed']), message: z.string().nullable() })
    .nullable(),
  /** Weekly evaluations, newest first (the final one is the report to HQ). */
  evaluations: z.array(smEvaluationSchema),
  /** Admin Sosmed on the campaign's account; null without an account. */
  adminSosmed: smAdminStatusSchema.nullable(),
  /** The last strategy job failed: its message (shown with "Coba lagi"). */
  failure: z
    .object({
      kind: z.enum(PM_JOB_KINDS),
      message: z.string(),
      at: isoDate,
      /** sm_produce: when the runner tries again by itself. */
      retryAt: isoDate.nullable(),
    })
    .nullable(),
  /**
   * Project tasks this mandate depends on. The campaign starts only when all are done
   * (or cancelled); their results/notes are given to the Manager's strategy.
   */
  prerequisites: z.array(
    z.object({
      ref: z.string(),
      title: z.string(),
      status: z.enum(PM_TASK_STATUSES),
      resolved: z.boolean(),
    }),
  ),
});
export type SmMandateDetailResponse = z.infer<typeof smMandateDetailResponseSchema>;

/** An Instagram account (Akun Sosial Media) a campaign can post to. */
export const smAccountOptionSchema = z.object({
  id: z.string(),
  username: z.string().nullable(),
  /** connected / error (needs a new token in Akun Sosial Media). */
  status: z.enum(['connected', 'error']),
  /** Why it cannot be taken now (running Publisher schedule / another campaign). */
  busyReason: z.string().nullable(),
});
export type SmAccountOptionDto = z.infer<typeof smAccountOptionSchema>;

export const smAccountOptionsResponseSchema = z.object({ items: z.array(smAccountOptionSchema) });
export type SmAccountOptionsResponse = z.infer<typeof smAccountOptionsResponseSchema>;
