import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * Business Development AIgency — BD Manager AIgent "Cek Proyeksi". One row per case:
 * the input (Bank Idea idea or manual description), each section's content (shared
 * BdModelContent, BdCapitalContent …), and the AI job state (one AI job per case at a
 * time, polled by the BD worker). Totals are computed, never stored.
 */

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const bdCaseStatus = pgEnum('bd_case_status', [
  'queued',
  'running',
  'review',
  'completed',
  'failed',
]);
export const bdPhase = pgEnum('bd_phase', ['draft', 'conclusion']);
export const bdSource = pgEnum('bd_source', ['bank_idea', 'manual']);
export const bdCapitalVersion = pgEnum('bd_capital_version', ['minimal', 'ideal']);

export const bdCases = pgTable(
  'bd_cases',
  {
    id: uuid().primaryKey().defaultRandom(),
    title: varchar({ length: 200 }).notNull(),
    source: bdSource().notNull(),
    /** Bank Idea idea it came from (no FK: other module's table). */
    bankIdeaId: uuid(),
    /** Owner's description (manual) or the idea summary at creation (Bank Idea). */
    description: text().notNull().default(''),
    /** Extra notes for the AI: assets owned, constraints. */
    notes: varchar({ length: 2000 }).notNull().default(''),
    status: bdCaseStatus().notNull().default('queued'),
    phase: bdPhase().notNull().default('draft'),
    capitalVersion: bdCapitalVersion().notNull().default('minimal'),
    model: jsonb(),
    capital: jsonb(),
    pricing: jsonb(),
    projection: jsonb(),
    conclusion: jsonb(),
    conclusionStale: boolean().notNull().default(false),
    /** Owner's revision note for the queued job (draft phase). */
    revisionNote: varchar({ length: 2000 }),
    errorMessage: varchar({ length: 1000 }),
    /** Claims of the current job (an interrupted one is re-queued up to a limit). */
    attempts: integer().notNull().default(0),
    durationMs: integer(),
    /** Provider details of the last job: cost, turns, model. Informational. */
    meta: jsonb(),
    createdById: uuid(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** When the case entered the queue (queue order). */
    queuedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp({ withTimezone: true }),
    heartbeatAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
    approvedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('bd_cases_created_idx').on(t.createdAt),
    index('bd_cases_status_queued_idx').on(t.status, t.queuedAt),
    index('bd_cases_bank_idea_idx').on(t.bankIdeaId),
    // At most one case runs at a time (the AI quota is shared).
    uniqueIndex('bd_cases_one_running')
      .on(t.status)
      .where(sql`${t.status} = 'running'`),
  ],
);
export type BdCaseRow = typeof bdCases.$inferSelect;

/** Single row (id = 1): Kriteria Proyeksi the conclusion is checked against + worker settings. */
export const bdSettings = pgTable('bd_settings', {
  id: integer().primaryKey().default(1),
  paybackNormalMaxMonths: integer().notNull().default(12),
  paybackPessimisticMaxMonths: integer().notNull().default(24),
  maxCapital: bigint({ mode: 'number' }),
  targetMonthlyProfit: bigint({ mode: 'number' }),
  /** Queued cases wait while paused (e.g. the Claude quota is low). */
  paused: boolean().notNull().default(false),
  draftTimeoutMinutes: integer().notNull().default(15),
  updatedById: uuid(),
  updatedAt: updatedAt(),
});
export type BdSettingsRow = typeof bdSettings.$inferSelect;
