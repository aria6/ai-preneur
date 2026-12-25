import { z } from 'zod';

/**
 * Business Development AIgency — BD Manager AIgent "Cek Proyeksi". One case answers: is
 * this business worth trying for me, and how? Worked out the way a business developer
 * does, from one small round instead of a long forecast:
 *
 *   1. plan    2–3 ways to run it, each with the costs of ONE round (a production run, a
 *              harvest, a project, a month of operation) and what that round yields
 *   2. market  ways to sell (price, fees) and what competitors charge
 *   3. model   the business model behind it
 *   → numbers + verdict computed by the API; the AI only explains them and lists the
 *     cheapest tests to do first.
 *
 * Amounts are whole Rupiah.
 */

// ---- Stages & status -------------------------------------------------------------------

/** Sections of a case (tabs on the page). */
export const BD_STAGES = ['conclusion', 'plan', 'market', 'model'] as const;
export type BdStage = (typeof BD_STAGES)[number];
export const BD_STAGE_LABELS: Record<BdStage, string> = {
  conclusion: 'Keputusan & Tes',
  plan: 'Cara Jalan & Biaya',
  market: 'Harga & Cara Jual',
  model: 'Model Bisnis',
};

export const BD_CASE_STATUSES = ['queued', 'running', 'review', 'completed', 'failed'] as const;
export type BdCaseStatus = (typeof BD_CASE_STATUSES)[number];
export const BD_CASE_STATUS_LABELS: Record<BdCaseStatus, string> = {
  queued: 'Menunggu giliran AI',
  running: 'AI bekerja',
  review: 'Menunggu review anda',
  completed: 'Disetujui',
  failed: 'Gagal',
};

/** What the AI does next: the whole draft, or only the conclusion (after numbers changed). */
export const BD_PHASES = ['draft', 'conclusion'] as const;
export type BdPhase = (typeof BD_PHASES)[number];

export const BD_SOURCES = ['bank_idea', 'manual'] as const;
export type BdSource = (typeof BD_SOURCES)[number];

/** Unit shown next to numbers: keep it short (the explanation goes in unitNote). */
export const BD_UNIT_LABEL_MAX = 12;
/** Largest amount accepted anywhere (Rp 10 triliun). */
export const BD_AMOUNT_MAX = 10_000_000_000_000;

const amount = z
  .number({ error: 'Isi angka' })
  .finite()
  .min(0, 'Tidak boleh minus')
  .max(BD_AMOUNT_MAX, 'Angka terlalu besar');
const text = (max: number) => z.string().trim().max(max);
const lines = (max: number, each = 500) => z.array(text(each)).max(max);

export const bdSourceSchema = z.object({ title: z.string(), url: z.string() });
export type BdSourceLink = z.infer<typeof bdSourceSchema>;

/** Where a number comes from. "estimate" = nobody confirmed it yet. */
export const BD_PRICE_SOURCES = ['research', 'estimate', 'owner'] as const;
export type BdPriceSource = (typeof BD_PRICE_SOURCES)[number];
export const BD_PRICE_SOURCE_LABELS: Record<BdPriceSource, string> = {
  research: 'Ada sumber',
  estimate: 'Perkiraan AI',
  owner: 'Input anda',
};

// ---- 1. Ways to run it -----------------------------------------------------------------

export const BD_COST_GROUPS = ['cycle', 'once', 'optional'] as const;
export type BdCostGroup = (typeof BD_COST_GROUPS)[number];
export const BD_COST_GROUP_LABELS: Record<BdCostGroup, string> = {
  cycle: 'Biaya tiap putaran',
  once: 'Biaya awal sekali',
  optional: 'Tidak wajib (tidak dihitung)',
};

export const bdCostSchema = z.object({
  group: z.enum(BD_COST_GROUPS),
  name: text(200).min(1, 'Nama wajib diisi'),
  qty: amount,
  /** "roll", "potong", "bulan" … */
  unit: text(40),
  price: amount,
  /** The owner already has it (or does it alone / with AI): listed but not counted. */
  owned: z.boolean(),
  note: text(500),
  source: z.enum(BD_PRICE_SOURCES),
  sourceUrl: z.string().max(1_000).nullable(),
});
export type BdCost = z.infer<typeof bdCostSchema>;

export const bdWaySchema = z.object({
  /** W1, W2 … */
  ref: text(10),
  name: text(120).min(1, 'Nama cara wajib diisi'),
  description: text(1_000),
  /** This is how the owner said they want to run it. */
  fromOwner: z.boolean(),
  /** What happens in one round, in order. */
  steps: lines(10, 300),
  /** What one round is: "1x produksi", "1 siklus panen", "1 bulan operasi". */
  cycleLabel: text(60).min(1, 'Isi nama putaran'),
  /** Days from paying for a round until its goods are sold and paid. */
  cycleDays: z.number().finite().min(1, 'Minimal 1 hari').max(1_825, 'Maksimal 5 tahun'),
  /** Units that can be sold from one round. */
  output: z.number().finite().min(1, 'Minimal 1').max(BD_AMOUNT_MAX),
  /** How `output` is worked out, including any supplier minimum. */
  outputNote: text(500),
  costs: z.array(bdCostSchema).min(1, 'Isi minimal satu biaya').max(40),
});
export type BdWay = z.infer<typeof bdWaySchema>;

export const bdPlanContentSchema = z.object({
  /** How the ways differ, in plain words. */
  summary: text(2_000),
  /** Short unit of one sale ("kg", "potong", "pesanan") — shown next to numbers. */
  unitLabel: text(40).min(1, 'Satuan wajib diisi'),
  unitNote: text(200),
  ways: z.array(bdWaySchema).min(1, 'Isi minimal satu cara').max(4),
  sources: z.array(bdSourceSchema).max(20),
});
export type BdPlanContent = z.infer<typeof bdPlanContentSchema>;

// ---- 2. Market -------------------------------------------------------------------------

export const bdSaleSchema = z.object({
  /** S1, S2 … */
  ref: text(10),
  /** Channel and price position, e.g. "Marketplace, harga standar". */
  name: text(120).min(1, 'Nama cara jual wajib diisi'),
  price: amount,
  /** Cut from the price: commissions, payment, affiliate (%). */
  feePct: z.number().finite().min(0).max(95, 'Maksimal 95%'),
  /** Fixed cost per unit sold: processing, shipping borne by the seller, returns. */
  feePerUnit: amount,
  feeNote: text(500),
  /** Who buys here and why at this price. */
  note: text(800),
  source: z.enum(BD_PRICE_SOURCES),
  sourceUrl: z.string().max(1_000).nullable(),
});
export type BdSale = z.infer<typeof bdSaleSchema>;

export const bdCompetitorSchema = z.object({
  name: text(200).min(1, 'Nama pesaing wajib diisi'),
  price: amount,
  /** As shown by the seller: "250+ terjual" (empty = unknown). */
  sold: text(60),
  note: text(300),
  url: z.string().max(1_000).nullable(),
});
export type BdCompetitor = z.infer<typeof bdCompetitorSchema>;

export const bdMarketContentSchema = z.object({
  summary: text(2_000),
  sales: z.array(bdSaleSchema).min(1, 'Isi minimal satu cara jual').max(5),
  /** Comparable offers only (same unit and class). */
  competitors: z.array(bdCompetitorSchema).max(12),
  sources: z.array(bdSourceSchema).max(20),
});
export type BdMarketContent = z.infer<typeof bdMarketContentSchema>;

// ---- 3. Business model -----------------------------------------------------------------

export const bdModelContentSchema = z.object({
  /** The business in 1–2 flowing paragraphs. */
  summary: text(3_000).min(1, 'Ringkasan wajib diisi'),
  valueProposition: z.object({
    problem: text(1_500),
    solution: text(1_500),
    /** Why buyers would pick this over their alternatives. */
    whyChooseUs: text(1_500),
    /** What buyers use today instead. */
    alternatives: text(1_500),
  }),
  /** Who pays. */
  customers: z
    .array(z.object({ segment: text(200).min(1), description: text(800) }))
    .min(1, 'Isi minimal satu pembeli')
    .max(6),
  /** Products / packages sold, with the unit they are sold in. */
  offers: z
    .array(z.object({ name: text(200).min(1), description: text(800), unit: text(60) }))
    .min(1, 'Isi minimal satu produk')
    .max(8),
  channels: lines(10),
  revenueStreams: lines(8),
  partners: lines(10),
  // Business Model Canvas blocks not covered above (older cases: empty).
  keyActivities: lines(8).default([]),
  keyResources: lines(8).default([]),
  customerRelationships: lines(6).default([]),
  keyRisks: lines(8),
  assumptions: lines(10),
  sources: z.array(bdSourceSchema).max(20),
});
export type BdModelContent = z.infer<typeof bdModelContentSchema>;

// ---- 4. Conclusion ---------------------------------------------------------------------

/** Decided by code from the numbers and the owner's limits (see `bdVerdict` in the API). */
export const BD_VERDICTS = ['go', 'pivot', 'stop'] as const;
export type BdVerdict = (typeof BD_VERDICTS)[number];
export const BD_VERDICT_LABELS: Record<BdVerdict, string> = {
  go: 'Coba',
  pivot: 'Ubah caranya',
  stop: 'Jangan',
};

export const BD_RISK_LEVELS = ['high', 'medium', 'low'] as const;
export type BdRiskLevel = (typeof BD_RISK_LEVELS)[number];
export const BD_RISK_LEVEL_LABELS: Record<BdRiskLevel, string> = {
  high: 'Tinggi',
  medium: 'Sedang',
  low: 'Rendah',
};

export const bdTestSchema = z.object({
  /** What is found out ("Ada yang mau bayar Rp 149.000"). */
  title: text(200).min(1),
  how: text(600),
  /** When it counts as passed, with a number. */
  pass: text(300),
  /** Money needed for the test (0 = free). */
  cost: amount,
});
export type BdTest = z.infer<typeof bdTestSchema>;

export const bdConclusionContentSchema = z.object({
  /** The combination the AI advises (refs of a way and a sale). */
  way: text(10),
  sale: text(10),
  /** Something money does not solve (illegal, licence out of reach); empty = none. */
  blocker: text(500),
  summary: text(3_000).min(1),
  reasons: lines(6, 600),
  /** What to change to make it work (verdict "Ubah caranya"). */
  changes: lines(6, 600),
  /** Cheapest tests first, before the round is paid for. */
  tests: z.array(bdTestSchema).max(6),
  /** When to stop: "Kalau setelah 30 hari terjual di bawah …". */
  stopRule: text(600),
  risks: z
    .array(
      z.object({
        title: text(200).min(1),
        level: z.enum(BD_RISK_LEVELS),
        impact: text(600),
        mitigation: text(600),
      }),
    )
    .max(8),
});
export type BdConclusionContent = z.infer<typeof bdConclusionContentSchema>;

export const BD_STAGE_SCHEMAS = {
  plan: bdPlanContentSchema,
  market: bdMarketContentSchema,
  model: bdModelContentSchema,
} as const;

// ---- Batas anda (criteria) + settings --------------------------------------------------

export const BD_DRAFT_TIMEOUT_MIN = 5;
export const BD_DRAFT_TIMEOUT_MAX = 60;

/** Share of a round assumed sold when judging how fast the one-time costs come back (%). */
export const BD_CAREFUL_SOLD_PCT = 80;
/** Outcomes shown for a round: all, most and half of it sold (%). */
export const BD_SOLD_STEPS = [100, BD_CAREFUL_SOLD_PCT, 50] as const;

/**
 * "Batas anda": what one Cek Proyeksi is judged against. Each case keeps its own copy
 * (default from Pengaturan when it is created; editable per case).
 */
export const bdCriteriaSchema = z.object({
  /** The costs of a round must be back when at most this share of it is sold (%). */
  maxBreakEvenPct: z.number().int().min(10, 'Minimal 10%').max(100, 'Maksimal 100%'),
  /** One-time costs must be back within this many months. */
  maxRecoverMonths: z.number().int().min(1, 'Minimal 1 bulan').max(60, 'Maksimal 60 bulan'),
  /** Money the owner is ready to lose on the first round (null = not checked). */
  maxCapital: amount.nullable(),
  /** Monthly profit wanted: used to work back the sales needed (null = not shown). */
  targetMonthlyProfit: amount.nullable(),
});
export type BdCriteria = z.infer<typeof bdCriteriaSchema>;

/** Pengaturan BD Manager: default criteria + how the AI worker runs. */
export const bdSettingsSchema = bdCriteriaSchema.extend({
  /** Queued cases wait (not run) while paused. */
  paused: z.boolean(),
  /** A draft (web research) stops and fails after this many minutes. */
  draftTimeoutMinutes: z.number().int().min(BD_DRAFT_TIMEOUT_MIN).max(BD_DRAFT_TIMEOUT_MAX),
});
export type BdSettings = z.infer<typeof bdSettingsSchema>;
export const BD_DEFAULT_SETTINGS: BdSettings = {
  maxBreakEvenPct: 70,
  maxRecoverMonths: 12,
  maxCapital: null,
  targetMonthlyProfit: null,
  paused: false,
  draftTimeoutMinutes: 15,
};

/** The criteria part of the settings (defaults for a new case). */
export const criteriaOf = (settings: BdCriteria): BdCriteria => ({
  maxBreakEvenPct: settings.maxBreakEvenPct,
  maxRecoverMonths: settings.maxRecoverMonths,
  maxCapital: settings.maxCapital,
  targetMonthlyProfit: settings.targetMonthlyProfit,
});

// ---- Computed numbers -------------------------------------------------------------------

export const BD_CRITERIA = ['unit_profit', 'break_even', 'market', 'recover', 'capital'] as const;
export type BdCriterion = (typeof BD_CRITERIA)[number];

export const bdCriterionCheckSchema = z.object({
  key: z.enum(BD_CRITERIA),
  label: z.string(),
  target: z.string(),
  actual: z.string(),
  passed: z.boolean(),
});
export type BdCriterionCheck = z.infer<typeof bdCriterionCheckSchema>;

export const bdOutcomeSchema = z.object({
  soldPct: z.number(),
  soldUnits: z.number(),
  /** Money received after fees. */
  received: z.number(),
  /** Result of an ordinary round. */
  profit: z.number(),
  /** Result of the first round, which also pays the one-time costs. */
  firstProfit: z.number(),
});
export type BdOutcome = z.infer<typeof bdOutcomeSchema>;

/** One way to run it combined with one way to sell. */
export const bdOptionSchema = z.object({
  way: z.string(),
  sale: z.string(),
  /** Received per unit after fees. */
  netPerUnit: z.number(),
  profitPerUnit: z.number(),
  /** Profit per unit as a share of the selling price (%). */
  marginPct: z.number().nullable(),
  /** Lowest price that does not lose money when the whole round is sold. */
  minPrice: z.number(),
  /** Units to sell to get the round's costs back (null = never). */
  breakEvenUnits: z.number().nullable(),
  breakEvenPct: z.number().nullable(),
  /** The same including the one-time costs; may be more than one round. */
  firstBreakEvenUnits: z.number().nullable(),
  /** Months until the one-time costs are back, at a careful share sold (null = never). */
  recoverMonths: z.number().nullable(),
  outcomes: z.array(bdOutcomeSchema),
  /** Working back from the owner's target monthly profit (null = no target / no profit). */
  target: z.object({ units: z.number(), rounds: z.number() }).nullable(),
  checks: z.array(bdCriterionCheckSchema),
  verdict: z.enum(BD_VERDICTS),
});
export type BdOption = z.infer<typeof bdOptionSchema>;

export const bdWayCalcSchema = z.object({
  ref: z.string(),
  /** Costs of one round. */
  cycle: z.number(),
  once: z.number(),
  /** cycle + once: money out for the first round = the most that can be lost. */
  firstOut: z.number(),
  unitCost: z.number(),
  /** Large costs nobody confirmed yet: ask for these prices first. */
  toConfirm: z.array(z.object({ name: z.string(), sharePct: z.number() })),
});
export type BdWayCalc = z.infer<typeof bdWayCalcSchema>;

export const bdCalcSchema = z.object({
  ways: z.array(bdWayCalcSchema),
  options: z.array(bdOptionSchema),
  /** Competitor prices (null = none found). */
  marketPrices: z.object({ min: z.number(), median: z.number(), max: z.number() }).nullable(),
  /** The advised combination and its verdict (blocker included). */
  recommended: z.object({ way: z.string(), sale: z.string(), verdict: z.enum(BD_VERDICTS) }),
});
export type BdCalc = z.infer<typeof bdCalcSchema>;

// ---- DTOs -------------------------------------------------------------------------------

const isoDate = z.string();

export const bdCaseItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  source: z.enum(BD_SOURCES),
  bankIdeaId: z.string().nullable(),
  status: z.enum(BD_CASE_STATUSES),
  /** Of the advised combination; null until concluded. */
  verdict: z.enum(BD_VERDICTS).nullable(),
  /** Which AI call runs (or failed) while not yet in review. */
  phase: z.enum(BD_PHASES),
  /** Written in the old 24-month format: must be recalculated to get numbers. */
  legacy: z.boolean(),
  errorMessage: z.string().nullable(),
  startedAt: isoDate.nullable(),
  /** Advised combination: money out for the first round, and the share to break even. */
  firstOut: z.number().nullable(),
  breakEvenPct: z.number().nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type BdCaseItemDto = z.infer<typeof bdCaseItemSchema>;

export const bdCaseListResponseSchema = z.object({ items: z.array(bdCaseItemSchema) });

export const bdCaseSchema = bdCaseItemSchema.extend({
  /** What the owner wrote (manual) or the idea summary (Bank Idea). */
  description: z.string(),
  /** How the owner wants to run it, in their words; always one of the compared ways. */
  ownerWay: z.string(),
  /** Extra notes for the AI (assets owned, constraints). */
  notes: z.string(),
  plan: bdPlanContentSchema.nullable(),
  market: bdMarketContentSchema.nullable(),
  model: bdModelContentSchema.nullable(),
  conclusion: bdConclusionContentSchema.nullable(),
  /** Old-format cases: the conclusion text of that time. */
  legacySummary: z.string().nullable(),
  /** Numbers or criteria changed after the conclusion was written. */
  conclusionStale: z.boolean(),
  criteria: bdCriteriaSchema,
  calc: bdCalcSchema.nullable(),
  /** Waiting cases ahead in the AI queue (queued only). */
  queuePosition: z.number().int().nullable(),
  approvedAt: isoDate.nullable(),
});
export type BdCaseDto = z.infer<typeof bdCaseSchema>;

export const bdCaseResponseSchema = z.object({ case: bdCaseSchema, settings: bdSettingsSchema });
export type BdCaseResponse = z.infer<typeof bdCaseResponseSchema>;

// ---- Requests ---------------------------------------------------------------------------

export const BD_DESCRIPTION_MAX = 4_000;
export const BD_NOTES_MAX = 2_000;

const createCommon = {
  ownerWay: z.string().trim().max(BD_NOTES_MAX).default(''),
  notes: z.string().trim().max(BD_NOTES_MAX).default(''),
  /** Omitted = the defaults in Pengaturan. */
  criteria: bdCriteriaSchema.optional(),
};

/** Start a Cek Proyeksi from a Bank Idea idea, or from a manual description. */
export const createBdCaseRequestSchema = z.union([
  z.object({ bankIdeaId: z.string().uuid(), ...createCommon }),
  z.object({
    title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(200),
    description: z
      .string()
      .trim()
      .min(20, 'Ceritakan idenya minimal 20 karakter')
      .max(BD_DESCRIPTION_MAX),
    ...createCommon,
  }),
]);
export type CreateBdCaseRequest = z.input<typeof createBdCaseRequestSchema>;

/** Sections the owner may edit (numbers are recomputed; the conclusion becomes stale). */
export const BD_EDITABLE_STAGES = ['plan', 'market', 'model'] as const;
export type BdEditableStage = (typeof BD_EDITABLE_STAGES)[number];

export const updateBdStageRequestSchema = z.object({ content: z.unknown() });

export const updateBdCriteriaRequestSchema = z.object({ criteria: bdCriteriaSchema });

export const bdSettingsResponseSchema = z.object({ settings: bdSettingsSchema });
