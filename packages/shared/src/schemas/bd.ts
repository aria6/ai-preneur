import { z } from 'zod';

/**
 * Business Development AIgency — BD Manager AIgent "Cek Proyeksi". One case answers: is
 * this business worth running for me? It starts from a Bank Idea idea or a manual
 * description; the AI drafts all sections in one go (business model, capital needs
 * minimal & ideal, pricing & margin, 24-month projection with 3 scenarios), then writes
 * the conclusion from the computed numbers. The owner reviews once at the end.
 *
 * The AI only writes text and assumptions; every total (capital, margin, monthly cash,
 * break-even, working capital) is computed by the API from those assumptions, so the
 * numbers stay consistent and change at once when the owner edits an assumption.
 * Amounts are whole Rupiah.
 */

// ---- Stages & status -------------------------------------------------------------------

/** Sections of a case (tabs on the page). */
export const BD_STAGES = ['model', 'capital', 'pricing', 'projection', 'conclusion'] as const;
export type BdStage = (typeof BD_STAGES)[number];
export const BD_STAGE_LABELS: Record<BdStage, string> = {
  model: 'Model Bisnis',
  capital: 'Kebutuhan Modal',
  pricing: 'Sistem Harga & Margin',
  projection: 'Proyeksi',
  conclusion: 'Kesimpulan & Risiko',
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

/** Months the projection covers. */
export const BD_PROJECTION_MONTHS = 24;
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

// ---- 1. Business model -----------------------------------------------------------------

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

// ---- 2. Capital needs ------------------------------------------------------------------

export const BD_CAPITAL_GROUPS = ['capex', 'monthly', 'launch'] as const;
export type BdCapitalGroup = (typeof BD_CAPITAL_GROUPS)[number];
export const BD_CAPITAL_GROUP_LABELS: Record<BdCapitalGroup, string> = {
  capex: 'Peralatan & setup (sekali beli)',
  monthly: 'Biaya tetap bulanan',
  launch: 'Biaya peluncuran',
};

export const BD_PRICE_SOURCES = ['research', 'estimate', 'owner'] as const;
export type BdPriceSource = (typeof BD_PRICE_SOURCES)[number];
export const BD_PRICE_SOURCE_LABELS: Record<BdPriceSource, string> = {
  research: 'Riset',
  estimate: 'Perkiraan AI',
  owner: 'Input anda',
};

export const BD_CAPITAL_VERSIONS = ['minimal', 'ideal'] as const;
export type BdCapitalVersion = (typeof BD_CAPITAL_VERSIONS)[number];
export const BD_CAPITAL_VERSION_LABELS: Record<BdCapitalVersion, string> = {
  minimal: 'Minimal',
  // Key stays "ideal" (stored data); shown as Menengah: comfortable and ready to grow,
  // not a large-scale setup.
  ideal: 'Menengah',
};

export const bdCapitalItemSchema = z.object({
  /** C1, C2 … */
  ref: text(10),
  group: z.enum(BD_CAPITAL_GROUPS),
  name: text(200).min(1, 'Nama wajib diisi'),
  /** "unit", "bulan", "paket" … */
  unit: text(40),
  /** Quantity in each version (0 = not in that version). Monthly items: per month. */
  minimalQty: amount,
  idealQty: amount,
  /** Price per unit in each version (e.g. used vs new equipment). */
  minimalPrice: amount,
  idealPrice: amount,
  /** The owner already has it: listed but not counted. */
  owned: z.boolean(),
  note: text(500),
  source: z.enum(BD_PRICE_SOURCES),
  sourceUrl: z.string().max(1_000).nullable(),
});
export type BdCapitalItem = z.infer<typeof bdCapitalItemSchema>;

export const bdCapitalContentSchema = z.object({
  summary: text(2_000),
  items: z.array(bdCapitalItemSchema).min(1, 'Isi minimal satu kebutuhan').max(60),
  sources: z.array(bdSourceSchema).max(20),
});
export type BdCapitalContent = z.infer<typeof bdCapitalContentSchema>;

// ---- 3. Pricing & margin ---------------------------------------------------------------

export const BD_PRICING_MODELS = [
  'per_unit',
  'package',
  'subscription',
  'wholesale',
  'mixed',
] as const;
export type BdPricingModel = (typeof BD_PRICING_MODELS)[number];
export const BD_PRICING_MODEL_LABELS: Record<BdPricingModel, string> = {
  per_unit: 'Per unit',
  package: 'Paket',
  subscription: 'Langganan',
  wholesale: 'Grosir / B2B',
  mixed: 'Campuran',
};

export const BD_PRICING_BASES = ['cost', 'competitor', 'value'] as const;
export type BdPricingBasis = (typeof BD_PRICING_BASES)[number];
export const BD_PRICING_BASIS_LABELS: Record<BdPricingBasis, string> = {
  cost: 'Dari biaya (HPP + margin)',
  competitor: 'Dari harga kompetitor',
  value: 'Dari nilai buat pembeli',
};

export const BD_TIERS = ['hemat', 'standar', 'premium'] as const;
export type BdTier = (typeof BD_TIERS)[number];
export const BD_TIER_LABELS: Record<BdTier, string> = {
  hemat: 'Hemat',
  standar: 'Standar',
  premium: 'Premium',
};

/**
 * Money paid for goods before they are sold and paid for (production, purchases). Not an
 * extra cost (it is part of the HPP), but cash the owner must have ready.
 */
export const bdStockSchema = z.object({
  /** Smallest production/purchase per round, all products together (0 = no minimum). */
  minBatch: amount,
  /** The same with the Menengah ("ideal") capital (null: same as Minimal). */
  minBatchIdeal: amount.nullable().default(null),
  /** Share of units buyers pay in full before production (%). */
  preorderPct: z.number().finite().min(0).max(100, 'Maksimal 100%'),
  /** Months between paying for the goods and receiving the buyers' money. */
  cashCycleMonths: z.number().finite().min(0).max(6, 'Maksimal 6 bulan'),
});
export type BdStock = z.infer<typeof bdStockSchema>;

export const bdCostItemSchema = z.object({
  name: text(200).min(1),
  amount,
  /** Paid before the unit is sold (materials, sewing), unlike e.g. marketplace fees. */
  prepaid: z.boolean().default(false),
});
export type BdCostItem = z.infer<typeof bdCostItemSchema>;

export const bdPricingProductSchema = z.object({
  /** P1, P2 … */
  ref: text(10),
  name: text(200).min(1, 'Nama produk wajib diisi'),
  unit: text(60),
  /** Variable cost per unit (HPP), item by item. */
  costItems: z.array(bdCostItemSchema).min(1, 'Isi minimal satu komponen HPP').max(15),
  prices: z.object({ hemat: amount, standar: amount, premium: amount }),
  /** The tier the projection uses. */
  chosenTier: z.enum(BD_TIERS),
  /** Share of units sold (%); shares are normalised when they do not add up to 100. */
  salesShare: z.number().finite().min(0).max(100),
  competitorPrices: z
    .array(
      z.object({
        name: text(200).min(1),
        price: amount,
        note: text(300),
        url: z.string().max(1_000).nullable(),
      }),
    )
    .max(10),
});
export type BdPricingProduct = z.infer<typeof bdPricingProductSchema>;

export const bdPricingContentSchema = z.object({
  summary: text(2_000),
  model: z.enum(BD_PRICING_MODELS),
  basis: z.enum(BD_PRICING_BASES),
  /** Why this pricing system, in plain words. */
  reasoning: text(2_000),
  products: z.array(bdPricingProductSchema).min(1, 'Isi minimal satu produk').max(8),
  /** null = nothing is bought or produced before it is sold (services, digital). */
  stock: bdStockSchema.nullable().default(null),
  sources: z.array(bdSourceSchema).max(20),
});
export type BdPricingContent = z.infer<typeof bdPricingContentSchema>;

// ---- 4. Projection ---------------------------------------------------------------------

export const BD_SCENARIOS = ['pessimistic', 'normal', 'optimistic'] as const;
export type BdScenario = (typeof BD_SCENARIOS)[number];
export const BD_SCENARIO_LABELS: Record<BdScenario, string> = {
  pessimistic: 'Pesimis',
  normal: 'Normal',
  optimistic: 'Optimis',
};

export const bdScenarioAssumptionSchema = z.object({
  /** Units sold in month 1 (all products together). */
  startUnits: amount,
  /** Monthly growth of units sold (%), until `maxUnits`. */
  growthPct: z.number().finite().min(-50, 'Minimal −50%').max(200, 'Maksimal 200%'),
  /** Ceiling per month with the Minimal capital (capacity or market). */
  maxUnits: amount,
  /** Ceiling per month with the Menengah ("ideal") capital (null: same as Minimal). */
  maxUnitsIdeal: amount.nullable().default(null),
  /** Why these numbers, in plain words. */
  reasoning: text(1_000),
});
export type BdScenarioAssumption = z.infer<typeof bdScenarioAssumptionSchema>;

export const bdProjectionContentSchema = z.object({
  summary: text(2_000),
  /** Short unit of one sale ("kg", "paket", "pesanan") — shown next to numbers. */
  unitLabel: text(40).min(1),
  /** What that unit means, shown once ("bawang putih, benih atau konsumsi"). */
  unitNote: text(200).default(''),
  scenarios: z.object({
    pessimistic: bdScenarioAssumptionSchema,
    normal: bdScenarioAssumptionSchema,
    optimistic: bdScenarioAssumptionSchema,
  }),
  /** Benchmarks behind the ramp-up (competitors, niche patterns). */
  benchmarks: lines(8),
  sources: z.array(bdSourceSchema).max(20),
});
export type BdProjectionContent = z.infer<typeof bdProjectionContentSchema>;

// ---- 5. Conclusion ---------------------------------------------------------------------

export const BD_VERDICTS = ['go', 'pivot', 'stop'] as const;
export type BdVerdict = (typeof BD_VERDICTS)[number];
export const BD_VERDICT_LABELS: Record<BdVerdict, string> = {
  go: 'Lanjut',
  pivot: 'Layak bersyarat',
  stop: 'Stop',
};

export const BD_RISK_LEVELS = ['high', 'medium', 'low'] as const;
export type BdRiskLevel = (typeof BD_RISK_LEVELS)[number];
export const BD_RISK_LEVEL_LABELS: Record<BdRiskLevel, string> = {
  high: 'Tinggi',
  medium: 'Sedang',
  low: 'Rendah',
};

export const bdConclusionContentSchema = z.object({
  verdict: z.enum(BD_VERDICTS),
  /** Capital version the owner should start with (the summary compares both). */
  recommendedVersion: z.enum(BD_CAPITAL_VERSIONS).default('minimal'),
  summary: text(3_000).min(1),
  reasons: lines(8, 600),
  risks: z
    .array(
      z.object({
        title: text(200).min(1),
        level: z.enum(BD_RISK_LEVELS),
        /** Effect on the projection, with numbers where possible. */
        impact: text(600),
        mitigation: text(600),
      }),
    )
    .max(10),
  /** Verdict "Layak bersyarat": the conditions (what to change first). */
  changes: lines(8, 600),
  nextSteps: lines(8, 600),
});
export type BdConclusionContent = z.infer<typeof bdConclusionContentSchema>;

export const BD_STAGE_SCHEMAS = {
  model: bdModelContentSchema,
  capital: bdCapitalContentSchema,
  pricing: bdPricingContentSchema,
  projection: bdProjectionContentSchema,
  conclusion: bdConclusionContentSchema,
} as const;

// ---- Kriteria Proyeksi (settings) ------------------------------------------------------

export const BD_DRAFT_TIMEOUT_MIN = 5;
export const BD_DRAFT_TIMEOUT_MAX = 60;

/**
 * Kriteria Proyeksi: what one Cek Proyeksi is judged against. Each case keeps its own
 * copy (default from Pengaturan when it is created; editable per case).
 */
export const bdCriteriaSchema = z.object({
  /** Payback (balik modal) in the normal scenario, at most this many months. */
  paybackNormalMaxMonths: z.number().int().min(1).max(BD_PROJECTION_MONTHS),
  paybackPessimisticMaxMonths: z.number().int().min(1).max(BD_PROJECTION_MONTHS),
  /** Most capital the owner wants to put in (null = not checked). */
  maxCapital: amount.nullable(),
  /** Monthly profit wanted once running (null = not checked). */
  targetMonthlyProfit: amount.nullable(),
});
export type BdCriteria = z.infer<typeof bdCriteriaSchema>;

/** Pengaturan BD Manager: default Kriteria Proyeksi + how the AI worker runs. */
export const bdSettingsSchema = bdCriteriaSchema.extend({
  /** Queued cases wait (not run) while paused. */
  paused: z.boolean(),
  /** A draft (web research) stops and fails after this many minutes. */
  draftTimeoutMinutes: z.number().int().min(BD_DRAFT_TIMEOUT_MIN).max(BD_DRAFT_TIMEOUT_MAX),
});
export type BdSettings = z.infer<typeof bdSettingsSchema>;
export const BD_DEFAULT_SETTINGS: BdSettings = {
  paybackNormalMaxMonths: 12,
  paybackPessimisticMaxMonths: 24,
  maxCapital: null,
  targetMonthlyProfit: null,
  paused: false,
  draftTimeoutMinutes: 15,
};

/** The criteria part of the settings (defaults for a new case). */
export const criteriaOf = (settings: BdCriteria): BdCriteria => ({
  paybackNormalMaxMonths: settings.paybackNormalMaxMonths,
  paybackPessimisticMaxMonths: settings.paybackPessimisticMaxMonths,
  maxCapital: settings.maxCapital,
  targetMonthlyProfit: settings.targetMonthlyProfit,
});

// ---- Computed numbers -------------------------------------------------------------------

export const bdCapitalTotalsSchema = z.object({
  capex: z.number(),
  monthly: z.number(),
  launch: z.number(),
  /** capex + launch (money out before the first sale). */
  upfront: z.number(),
});
export type BdCapitalTotals = z.infer<typeof bdCapitalTotalsSchema>;

export const bdProductCalcSchema = z.object({
  ref: z.string(),
  hpp: z.number(),
  /** Per tier: price, gross profit per unit, gross margin %. */
  tiers: z.record(
    z.enum(BD_TIERS),
    z.object({ price: z.number(), grossProfit: z.number(), marginPct: z.number().nullable() }),
  ),
  /** Normalised share of units (0–1). */
  share: z.number(),
});
export type BdProductCalc = z.infer<typeof bdProductCalcSchema>;

export const bdMonthSchema = z.object({
  month: z.number().int(),
  units: z.number(),
  revenue: z.number(),
  variableCost: z.number(),
  fixedCost: z.number(),
  profit: z.number(),
  /** Money tied up in goods for the next month, already paid at the end of this month. */
  stock: z.number(),
  /** Money in hand at the end of the month: profit so far − upfront spend − stock. */
  cash: z.number(),
});
export type BdMonth = z.infer<typeof bdMonthSchema>;

export const bdScenarioResultSchema = z.object({
  scenario: z.enum(BD_SCENARIOS),
  /** Cash before the first sale: −(upfront + first stock). */
  startCash: z.number(),
  months: z.array(bdMonthSchema),
  /** First month with a monthly profit ≥ 0 (null = not within the horizon). */
  profitableMonth: z.number().int().nullable(),
  /** First month the cumulative cash is back at ≥ 0: balik modal (null = not within). */
  paybackMonth: z.number().int().nullable(),
  /** stockCapital + lossCapital + bufferCapital. */
  workingCapital: z.number(),
  /** Stock part of the deepest cash need. */
  stockCapital: z.number(),
  /** Operating losses to cover until then. */
  lossCapital: z.number(),
  /** One month of fixed costs. */
  bufferCapital: z.number(),
  /** upfront + workingCapital. */
  totalCapital: z.number(),
  /** Profit in the last month of the horizon. */
  endMonthlyProfit: z.number(),
  totalProfit: z.number(),
});
export type BdScenarioResult = z.infer<typeof bdScenarioResultSchema>;

export const BD_CRITERIA = ['payback_normal', 'payback_pessimistic', 'capital', 'profit'] as const;
export type BdCriterion = (typeof BD_CRITERIA)[number];

export const bdCriterionCheckSchema = z.object({
  key: z.enum(BD_CRITERIA),
  label: z.string(),
  target: z.string(),
  actual: z.string(),
  passed: z.boolean(),
});
export type BdCriterionCheck = z.infer<typeof bdCriterionCheckSchema>;

export const bdCalcSchema = z.object({
  capital: z.record(z.enum(BD_CAPITAL_VERSIONS), bdCapitalTotalsSchema).nullable(),
  products: z.array(bdProductCalcSchema).nullable(),
  /** Blended price and HPP per unit (chosen tiers, sales shares). */
  unit: z.object({ price: z.number(), hpp: z.number(), prepaid: z.number() }).nullable(),
  /** Highest average HPP that still passes both payback criteria (null = none does). */
  maxHpp: z.number().nullable(),
  scenarios: z.array(bdScenarioResultSchema).nullable(),
  /** Kriteria Proyeksi checked against the numbers (unchecked criteria left out). */
  criteria: z.array(bdCriterionCheckSchema).nullable(),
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
  verdict: z.enum(BD_VERDICTS).nullable(),
  /** Which AI call runs (or failed) while not yet in review. */
  phase: z.enum(BD_PHASES),
  /** Capital version the list numbers use (the recommended one; Minimal until concluded). */
  capitalVersion: z.enum(BD_CAPITAL_VERSIONS),
  errorMessage: z.string().nullable(),
  startedAt: isoDate.nullable(),
  /** Normal scenario with the recommended capital version (Minimal until concluded). */
  paybackMonth: z.number().int().nullable(),
  totalCapital: z.number().nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type BdCaseItemDto = z.infer<typeof bdCaseItemSchema>;

export const bdCaseListResponseSchema = z.object({ items: z.array(bdCaseItemSchema) });

export const bdCaseSchema = bdCaseItemSchema.extend({
  /** What the owner wrote (manual) or the idea summary (Bank Idea). */
  description: z.string(),
  /** Extra notes for the AI (assets owned, constraints). */
  notes: z.string(),
  model: bdModelContentSchema.nullable(),
  capital: bdCapitalContentSchema.nullable(),
  pricing: bdPricingContentSchema.nullable(),
  projection: bdProjectionContentSchema.nullable(),
  conclusion: bdConclusionContentSchema.nullable(),
  /** Numbers or criteria changed after the conclusion was written. */
  conclusionStale: z.boolean(),
  /** This case's Kriteria Proyeksi. */
  criteria: bdCriteriaSchema,
  /** Every number per capital version (the page shows one version at a time). */
  calcByVersion: z.record(z.enum(BD_CAPITAL_VERSIONS), bdCalcSchema),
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

/** Start a Cek Proyeksi from a Bank Idea idea, or from a manual description. */
/** Omitted criteria = the defaults in Pengaturan. */
export const createBdCaseRequestSchema = z.union([
  z.object({
    bankIdeaId: z.string().uuid(),
    notes: z.string().trim().max(BD_NOTES_MAX).default(''),
    criteria: bdCriteriaSchema.optional(),
  }),
  z.object({
    criteria: bdCriteriaSchema.optional(),
    title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(200),
    description: z
      .string()
      .trim()
      .min(20, 'Ceritakan idenya minimal 20 karakter')
      .max(BD_DESCRIPTION_MAX),
    notes: z.string().trim().max(BD_NOTES_MAX).default(''),
  }),
]);
export type CreateBdCaseRequest = z.input<typeof createBdCaseRequestSchema>;

/** Sections the owner may edit (numbers are recomputed; the conclusion becomes stale). */
export const BD_EDITABLE_STAGES = ['model', 'capital', 'pricing', 'projection'] as const;
export type BdEditableStage = (typeof BD_EDITABLE_STAGES)[number];

export const updateBdStageRequestSchema = z.object({ content: z.unknown() });

export const updateBdCriteriaRequestSchema = z.object({ criteria: bdCriteriaSchema });

export const bdSettingsResponseSchema = z.object({ settings: bdSettingsSchema });
