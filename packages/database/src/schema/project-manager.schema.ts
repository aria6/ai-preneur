/**
 * Project Manager HQ tables.
 * Owner: apps/api/src/modules/project-manager — no other module may query these tables directly.
 *
 * Self-contained (no imports from other schema files) so Drizzle Kit can load it
 * standalone. `bank_idea_id` and the user ids therefore have no FK; a deleted idea
 * leaves the project with its idea snapshot.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  text,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
// $onUpdate must return a Date (drizzle-orm 0.44 wraps it in a timestamp param).
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const pmProjectStatus = pgEnum('pm_project_status', [
  'charter_drafting',
  'charter_review',
  'delegation_drafting',
  'delegation_review',
  'running',
  'report_drafting',
  'report_review',
  'completed',
  'cancelled',
]);
export const pmDocumentKind = pgEnum('pm_document_kind', [
  'charter',
  'delegation',
  'report',
  'sm_strategy',
  'sm_evaluation',
]);
export const pmDocumentStatus = pgEnum('pm_document_status', ['pending', 'approved', 'superseded']);
export const pmDocumentSource = pgEnum('pm_document_source', ['ai', 'edited']);
export const pmDepartment = pgEnum('pm_department', [
  'social_media',
  'business_development',
  'software_house',
  'digital_marketing',
  'digital_content',
  'education',
  'iot',
  'food_estate',
]);
export const pmAssignee = pgEnum('pm_assignee', ['hq', 'owner', 'department']);
export const pmTaskStatus = pgEnum('pm_task_status', [
  'todo',
  'queued',
  'running',
  'review',
  'failed',
  'waiting_department',
  'done',
  'cancelled',
]);
export const pmMandateStatus = pgEnum('pm_mandate_status', [
  'awaiting_department',
  'in_progress',
  'completed',
]);
export const pmDecisionKind = pgEnum('pm_decision_kind', [
  'charter_review',
  'delegation_review',
  'task_review',
  'report_review',
  'sm_strategy_review',
  /** A content video is ready: approve before it is posted. */
  'sm_content_review',
  /** A content piece needs the owner: postponed (not approved in time) or failed. */
  'sm_content_issue',
  /** A Business Case stage is ready for the owner (BD Manager AIgent). */
  'bd_stage_review',
]);
export const pmDecisionStatus = pgEnum('pm_decision_status', ['open', 'resolved']);
export const pmDecisionResolution = pgEnum('pm_decision_resolution', [
  'approved',
  'revised',
  'cancelled',
]);
export const pmJobKind = pgEnum('pm_job_kind', [
  'charter',
  'delegation',
  'task',
  'report',
  'sync',
  'sm_strategy',
  /** Creator: video recipes (script, caption) for the coming week's contents. */
  'sm_produce',
  /** Weekly evaluation (and the final department report). */
  'sm_evaluation',
  /** AI Designer: 3 video themes (color palettes) for the campaign. */
  'sm_theme',
  /** BD Manager AIgent: drafts the case's current stage. */
  'bd_stage',
]);
export const pmJobStatus = pgEnum('pm_job_status', [
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
]);

// ---- Projects ------------------------------------------------------------------------

export const pmProjects = pgTable(
  'pm_projects',
  {
    id: uuid().primaryKey().defaultRandom(),
    title: varchar({ length: 200 }).notNull(),
    /** The owner's original free-form instruction ("Perintah"), if any. */
    command: varchar({ length: 4000 }).notNull().default(''),
    goal: varchar({ length: 2000 }).notNull(),
    objective: varchar({ length: 2000 }).notNull().default(''),
    durationDays: integer(),
    status: pmProjectStatus().notNull().default('charter_drafting'),
    /** Bank Idea the project follows up, if any (no FK: other module's table). */
    bankIdeaId: uuid(),
    /** PmIdeaSnapshot copied at creation, so later idea edits do not change the project. */
    ideaSnapshot: jsonb(),
    startedAt: timestamp({ withTimezone: true }),
    closedAt: timestamp({ withTimezone: true }),
    archivedAt: timestamp({ withTimezone: true }),
    createdById: uuid(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('pm_projects_archived_created_idx').on(t.archivedAt, t.createdAt),
    index('pm_projects_bank_idea_idx').on(t.bankIdeaId),
  ],
);

// ---- Versioned documents (charter, delegation plan, final report) --------------------

export const pmDocuments = pgTable(
  'pm_documents',
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    kind: pmDocumentKind().notNull(),
    /** 1, 2, 3 … per project and kind. */
    version: integer().notNull(),
    status: pmDocumentStatus().notNull().default('pending'),
    source: pmDocumentSource().notNull().default('ai'),
    /** PmCharterContent | PmDelegationContent | PmReportContent (shared contract). */
    content: jsonb().notNull(),
    /** The owner's note that this AI version answers. */
    revisionNote: varchar({ length: 2000 }),
    meta: jsonb(),
    createdAt: createdAt(),
    decidedAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex('pm_documents_project_kind_version').on(t.projectId, t.kind, t.version)],
);

// ---- Mandates and tasks --------------------------------------------------------------

export const pmMandates = pgTable(
  'pm_mandates',
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    department: pmDepartment().notNull(),
    /** For the owner, in everyday words. */
    summary: varchar({ length: 1000 }).notNull().default(''),
    /** Detailed instruction for the department's AI. */
    scope: varchar({ length: 2000 }).notNull(),
    /** Owner edited it: the AI rewrites `scope` (job kind "sync"). */
    instructionStale: boolean().notNull().default(false),
    deliverables: jsonb().$type<string[]>().notNull().default([]),
    successCriteria: jsonb().$type<string[]>().notNull().default([]),
    deadlineDay: integer(),
    status: pmMandateStatus().notNull().default('awaiting_department'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('pm_mandates_project_department').on(t.projectId, t.department)],
);

export const pmTasks = pgTable(
  'pm_tasks',
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    mandateId: uuid().references(() => pmMandates.id, { onDelete: 'set null' }),
    /** T1, T2 … unique per project (dependencies refer to it). */
    ref: varchar({ length: 10 }).notNull(),
    sortOrder: integer().notNull(),
    title: varchar({ length: 200 }).notNull(),
    /** Owner-facing texts (plain language). */
    summary: varchar({ length: 1000 }).notNull().default(''),
    why: varchar({ length: 1000 }).notNull().default(''),
    outcome: varchar({ length: 1000 }).notNull().default(''),
    ownerSteps: jsonb().$type<string[]>().notNull().default([]),
    /** Technical instruction for the executing AI. */
    description: varchar({ length: 2000 }).notNull().default(''),
    /** Owner edited it: the AI rewrites `description` first; HQ tasks wait. */
    instructionStale: boolean().notNull().default(false),
    assignee: pmAssignee().notNull(),
    department: pmDepartment(),
    dependsOn: jsonb().$type<string[]>().notNull().default([]),
    dueDay: integer(),
    status: pmTaskStatus().notNull().default('todo'),
    /** PmTaskResult[] (HQ tasks), oldest first. */
    results: jsonb().notNull().default([]),
    /** Owner's note (manual tasks). */
    note: varchar({ length: 2000 }).notNull().default(''),
    errorMessage: varchar({ length: 1000 }),
    completedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('pm_tasks_project_ref').on(t.projectId, t.ref),
    index('pm_tasks_project_order_idx').on(t.projectId, t.sortOrder),
  ],
);

// ---- Decisions (Inbox Keputusan) ------------------------------------------------------

export const pmDecisions = pgTable(
  'pm_decisions',
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    kind: pmDecisionKind().notNull(),
    /** Document id (charter/delegation/report) or task id. */
    refId: uuid().notNull(),
    title: varchar({ length: 300 }).notNull(),
    status: pmDecisionStatus().notNull().default('open'),
    resolution: pmDecisionResolution(),
    resolvedById: uuid(),
    createdAt: createdAt(),
    resolvedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('pm_decisions_status_created_idx').on(t.status, t.createdAt),
    index('pm_decisions_project_idx').on(t.projectId),
    // One open decision per thing to review.
    uniqueIndex('pm_decisions_one_open_per_ref')
      .on(t.refId)
      .where(sql`${t.status} = 'open'`),
  ],
);

// ---- AI jobs (queue) -----------------------------------------------------------------

export const pmAiJobs = pgTable(
  'pm_ai_jobs',
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    kind: pmJobKind().notNull(),
    /** Set for kind = task. */
    taskId: uuid().references(() => pmTasks.id, { onDelete: 'cascade' }),
    /** "Minta revisi" note this job answers. */
    revisionNote: varchar({ length: 2000 }),
    status: pmJobStatus().notNull().default('queued'),
    errorMessage: varchar({ length: 1000 }),
    attempts: integer().notNull().default(0),
    durationMs: integer(),
    /** Provider details: cost, turns, model. Informational. */
    meta: jsonb(),
    requestedById: uuid(),
    createdAt: createdAt(),
    startedAt: timestamp({ withTimezone: true }),
    heartbeatAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('pm_ai_jobs_status_created_idx').on(t.status, t.createdAt),
    index('pm_ai_jobs_project_created_idx').on(t.projectId, t.createdAt),
    // One queued/running job per HQ task, and per project for charter/delegation/report.
    uniqueIndex('pm_ai_jobs_one_active_per_task')
      .on(t.taskId)
      .where(sql`${t.status} in ('queued', 'running') and ${t.taskId} is not null`),
    uniqueIndex('pm_ai_jobs_one_active_per_project_kind')
      .on(t.projectId, t.kind)
      .where(sql`${t.status} in ('queued', 'running') and ${t.kind} <> 'task'`),
    uniqueIndex('pm_ai_jobs_one_running')
      .on(t.status)
      .where(sql`${t.status} = 'running'`),
  ],
);

// ---- Social Media Manager AIgent (department of PM HQ) -------------------------------

export const pmSmCampaignStatus = pgEnum('pm_sm_campaign_status', [
  'strategy_drafting',
  'strategy_review',
  /** Strategy approved; production waits until an account is attached. */
  'waiting_account',
  'running',
  'completed',
  'cancelled',
]);
export const pmSmContentStatus = pgEnum('pm_sm_content_status', [
  'planned',
  /** Waiting for / in the Creator AI job. */
  'scripting',
  'rendering',
  /** Video ready, waiting for the owner. */
  'review',
  'approved',
  'publishing',
  'published',
  /** Not approved 30 minutes before its time: never posted, the owner decides. */
  'postponed',
  'failed',
  'cancelled',
]);

/**
 * A social media mandate carried out as a campaign. `accountId` is the Instagram account
 * (Akun Sosial Media) it posts to — optional until production; no FK: sm_accounts
 * belongs to the social-media module, which also keeps the account's reservation.
 */
export const pmSmCampaigns = pgTable(
  'pm_sm_campaigns',
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    mandateId: uuid()
      .notNull()
      .references(() => pmMandates.id, { onDelete: 'cascade' }),
    status: pmSmCampaignStatus().notNull().default('strategy_drafting'),
    accountId: uuid(),
    /** Snapshot for display (the account may be reconnected later). */
    accountUsername: varchar({ length: 150 }),
    /** Language of the content itself (scripts, captions, voice). */
    language: varchar({ length: 10 }).notNull().default('id'),
    /** Day 1 of the calendar (Asia/Jakarta). */
    startDate: date({ mode: 'string' }).notNull(),
    /** Narration voice (Edge TTS short name); null = the language's default voice. */
    voice: varchar({ length: 100 }),
    /** Speaking rate change in percent and pitch change in Hz. */
    voiceRate: integer().notNull().default(6),
    voicePitch: integer().notNull().default(0),
    /** Theme of the videos: a built-in palette key (SmPalette) or `tema:<id>`. */
    videoPalette: varchar({ length: 60 }).notNull().default('ungu'),
    /** The owner saved a theme: the Desainer Tema no longer applies its pick. */
    videoThemeByOwner: boolean().notNull().default(false),
    /** The Desainer Tema's latest pick (`videoPalette` value) and why. */
    videoThemeSuggestion: varchar({ length: 60 }),
    videoThemeReason: varchar({ length: 300 }),
    /** Backsound + sound effects on the videos. */
    videoMusic: boolean().notNull().default(true),
    /** Background motif (SmBackdrop); null = the one the theme suggests. */
    videoBackdrop: varchar({ length: 20 }),
    /** Last campaign week whose evaluation was written (0 = none yet). */
    evaluatedWeek: integer().notNull().default(0),
    createdById: uuid(),
    completedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('pm_sm_campaigns_project_idx').on(t.projectId),
    uniqueIndex('pm_sm_campaigns_one_open_per_mandate')
      .on(t.mandateId)
      .where(sql`${t.status} <> 'cancelled'`),
  ],
);

/** One planned content piece of an approved campaign calendar. */
export const pmSmContents = pgTable(
  'pm_sm_contents',
  {
    id: uuid().primaryKey().defaultRandom(),
    campaignId: uuid()
      .notNull()
      .references(() => pmSmCampaigns.id, { onDelete: 'cascade' }),
    /** K1, K2 … as in the strategy. */
    ref: varchar({ length: 10 }).notNull(),
    sortOrder: integer().notNull(),
    scheduledAt: timestamp({ withTimezone: true }).notNull(),
    pillar: varchar({ length: 100 }).notNull(),
    /** For the owner: the topic and what the viewer gets. */
    title: varchar({ length: 200 }).notNull(),
    summary: varchar({ length: 1000 }).notNull(),
    /** For the Creator AI: angle, hook idea, key points. */
    brief: varchar({ length: 2000 }).notNull().default(''),
    template: varchar({ length: 30 }).notNull(),
    /** The owner changed the topic text: it wins over `brief` for the Creator. */
    ownerEdited: boolean().notNull().default(false),
    status: pmSmContentStatus().notNull().default('planned'),
    /** The Creator's video recipe (SmVideoRecipe); edited by the owner during review. */
    recipe: jsonb(),
    /** "Minta revisi" note for the next Creator run. */
    revisionNote: varchar({ length: 2000 }),
    /** "Produksi sekarang": produced before its time, rendered right away. */
    rushRequestedAt: timestamp({ withTimezone: true }),
    /** The latest content render. */
    renderId: uuid(),
    reviewOpenedAt: timestamp({ withTimezone: true }),
    remindedAt: timestamp({ withTimezone: true }),
    approvedAt: timestamp({ withTimezone: true }),
    approvedById: uuid(),
    /** Why it was postponed / failed, shown to the owner. */
    errorMessage: varchar({ length: 1000 }),
    // Publishing (same crash-safe steps as the Publisher: container → publish request).
    publishAttempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }),
    containerId: varchar({ length: 128 }),
    publishStartedAt: timestamp({ withTimezone: true }),
    publishRequestedAt: timestamp({ withTimezone: true }),
    externalMediaId: varchar({ length: 128 }),
    externalUrl: varchar({ length: 500 }),
    publishedAt: timestamp({ withTimezone: true }),
    /** Video files removed from media storage (retention). */
    mediaDeletedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('pm_sm_contents_campaign_ref').on(t.campaignId, t.ref),
    index('pm_sm_contents_scheduled_idx').on(t.scheduledAt),
    index('pm_sm_contents_status_scheduled_idx').on(t.status, t.scheduledAt),
  ],
);

export const pmSmRenderStatus = pgEnum('pm_sm_render_status', [
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
]);
export const pmSmRenderKind = pgEnum('pm_sm_render_kind', ['sample', 'content']);

/**
 * A video render (Remotion): a template sample for the owner, or a content piece. Run one
 * at a time by the render worker; files live in media storage under the campaign.
 */
export const pmSmRenders = pgTable(
  'pm_sm_renders',
  {
    id: uuid().primaryKey().defaultRandom(),
    campaignId: uuid()
      .notNull()
      .references(() => pmSmCampaigns.id, { onDelete: 'cascade' }),
    contentId: uuid().references(() => pmSmContents.id, { onDelete: 'cascade' }),
    kind: pmSmRenderKind().notNull(),
    /** Rendered right away, outside the off-peak hours (the owner is waiting for it). */
    urgent: boolean().notNull().default(false),
    template: varchar({ length: 30 }).notNull(),
    status: pmSmRenderStatus().notNull().default('queued'),
    /** The video recipe (SmVideoRecipe) and the voice settings used. */
    recipe: jsonb().notNull(),
    voice: jsonb().notNull(),
    /** 0–100 while running. */
    progress: integer().notNull().default(0),
    videoKey: varchar({ length: 300 }),
    thumbnailKey: varchar({ length: 300 }),
    durationSec: integer(),
    sizeBytes: integer(),
    errorMessage: text(),
    requestedById: uuid(),
    startedAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('pm_sm_renders_campaign_idx').on(t.campaignId),
    index('pm_sm_renders_status_idx').on(t.status, t.createdAt),
  ],
);

export type PmProjectRow = typeof pmProjects.$inferSelect;
export type PmDocumentRow = typeof pmDocuments.$inferSelect;
export type PmMandateRow = typeof pmMandates.$inferSelect;
export type PmTaskRow = typeof pmTasks.$inferSelect;
export type PmDecisionRow = typeof pmDecisions.$inferSelect;
export type PmAiJobRow = typeof pmAiJobs.$inferSelect;
export type PmSmCampaignRow = typeof pmSmCampaigns.$inferSelect;
export type PmSmContentRow = typeof pmSmContents.$inferSelect;
export type PmSmRenderRow = typeof pmSmRenders.$inferSelect;

// ---- Media storage (Sistem → Penyimpanan Aset) ----------------------------------------

/**
 * Single row (id = 1): how long rendered campaign videos are kept after they were posted.
 * `retentionDays` null = keep forever; 0 = delete right after posting.
 */
export const pmMediaSettings = pgTable('pm_media_settings', {
  id: integer().primaryKey().default(1),
  retentionDays: integer().default(0),
  updatedById: uuid(),
  updatedAt: updatedAt(),
});
export type PmMediaSettingsRow = typeof pmMediaSettings.$inferSelect;

/** Video themes (color palettes) made by the AI Designer, reusable. */
export const pmSmThemes = pgTable('pm_sm_themes', {
  id: uuid().primaryKey().defaultRandom(),
  /** Campaign it was made for (listed first there). */
  campaignId: uuid().references(() => pmSmCampaigns.id, { onDelete: 'set null' }),
  name: varchar({ length: 60 }).notNull(),
  description: varchar({ length: 300 }).notNull().default(''),
  /** SmPaletteColors (contrast already checked). */
  colors: jsonb().notNull(),
  createdAt: createdAt(),
});

export type PmSmThemeRow = typeof pmSmThemes.$inferSelect;

// ---- BD Manager AIgent (Business Development department of PM HQ) ----------------------

export const pmBdCaseStatus = pgEnum('pm_bd_case_status', [
  'drafting',
  'review',
  'completed',
  'cancelled',
]);
export const pmBdStage = pgEnum('pm_bd_stage', [
  'model',
  'capital',
  'pricing',
  'projection',
  'conclusion',
]);
export const pmBdCapitalVersion = pgEnum('pm_bd_capital_version', ['minimal', 'ideal']);

/**
 * One Business Case per business development mandate. Each stage's content (shared
 * BdModelContent, BdCapitalContent …) lives in its own column; the column of `stage`
 * holds the draft while `status` = review. Totals are computed, never stored.
 */
export const pmBdCases = pgTable(
  'pm_bd_cases',
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid()
      .notNull()
      .references(() => pmProjects.id, { onDelete: 'cascade' }),
    mandateId: uuid()
      .notNull()
      .references(() => pmMandates.id, { onDelete: 'cascade' }),
    status: pmBdCaseStatus().notNull().default('drafting'),
    stage: pmBdStage().notNull().default('model'),
    capitalVersion: pmBdCapitalVersion().notNull().default('minimal'),
    model: jsonb(),
    capital: jsonb(),
    pricing: jsonb(),
    projection: jsonb(),
    conclusion: jsonb(),
    /** Numbers changed after the conclusion was written. */
    conclusionStale: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    completedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('pm_bd_cases_project_idx').on(t.projectId),
    // One open case per mandate (a cancelled one may be followed by a new one).
    uniqueIndex('pm_bd_cases_one_open_per_mandate')
      .on(t.mandateId)
      .where(sql`${t.status} <> 'cancelled'`),
  ],
);
export type PmBdCaseRow = typeof pmBdCases.$inferSelect;

/** Single row (id = 1): Kriteria Proyeksi the conclusion is checked against. */
export const pmBdSettings = pgTable('pm_bd_settings', {
  id: integer().primaryKey().default(1),
  paybackNormalMaxMonths: integer().notNull().default(12),
  paybackPessimisticMaxMonths: integer().notNull().default(24),
  maxCapital: bigint({ mode: 'number' }),
  targetMonthlyProfit: bigint({ mode: 'number' }),
  updatedById: uuid(),
  updatedAt: updatedAt(),
});
export type PmBdSettingsRow = typeof pmBdSettings.$inferSelect;
