import type { BdCaseRow } from '@ai-preneur/database';
import {
  bdCriteriaSchema,
  criteriaOf,
  type BdCalc,
  type BdCaseDto,
  type BdCaseItemDto,
  type BdConclusionContent,
  type BdCriteria,
  type BdMarketContent,
  type BdModelContent,
  type BdPlanContent,
  type BdSettings,
} from '@ai-preneur/shared';

import type { BdDraft } from './ai/bd-prompts.js';
import { computeCase } from './bd.calc.js';

/** Written in the old 24-month format: it has a model but no ways to run it. */
export const isLegacy = (row: BdCaseRow) => row.plan === null && row.model !== null;

/** The sections of the current format (an old-format conclusion has another shape). */
export function contentsOf(row: BdCaseRow) {
  return {
    plan: (row.plan as BdPlanContent | null) ?? null,
    market: (row.market as BdMarketContent | null) ?? null,
    model: (row.model as BdModelContent | null) ?? null,
    conclusion: isLegacy(row) ? null : ((row.conclusion as BdConclusionContent | null) ?? null),
  };
}

/** The drafted sections, or null when the draft is not complete. */
export function draftOf(row: BdCaseRow): BdDraft | null {
  const { plan, market, model } = contentsOf(row);
  return plan && market && model ? { plan, market, model } : null;
}

/** The case's own criteria (older rows: the current defaults, keeping the money limits). */
export function criteriaOfRow(row: BdCaseRow, settings: BdSettings): BdCriteria {
  const own = { ...criteriaOf(settings), ...(row.criteria as Partial<BdCriteria> | null) };
  return bdCriteriaSchema.parse(own);
}

export function calcOf(row: BdCaseRow, criteria: BdCriteria): BdCalc | null {
  const { plan, market, conclusion } = contentsOf(row);
  return plan && market ? computeCase(plan, market, criteria, conclusion) : null;
}

function itemDto(row: BdCaseRow, calc: BdCalc | null): BdCaseItemDto {
  const recommended = contentsOf(row).conclusion ? (calc?.recommended ?? null) : null;
  const way = calc?.ways.find((w) => w.ref === recommended?.way);
  const option = calc?.options.find(
    (o) => o.way === recommended?.way && o.sale === recommended.sale,
  );
  return {
    id: row.id,
    title: row.title,
    source: row.source,
    bankIdeaId: row.bankIdeaId,
    status: row.status,
    verdict: recommended?.verdict ?? null,
    phase: row.phase,
    legacy: isLegacy(row),
    errorMessage: row.errorMessage,
    startedAt: row.startedAt?.toISOString() ?? null,
    firstOut: way?.firstOut ?? null,
    breakEvenPct: option?.breakEvenPct ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const toItemDto = (row: BdCaseRow, settings: BdSettings): BdCaseItemDto =>
  itemDto(row, calcOf(row, criteriaOfRow(row, settings)));

export function toCaseDto(
  row: BdCaseRow,
  settings: BdSettings,
  queuePosition: number | null,
): BdCaseDto {
  const criteria = criteriaOfRow(row, settings);
  const calc = calcOf(row, criteria);
  const old = isLegacy(row) ? (row.conclusion as { summary?: unknown } | null) : null;
  return {
    ...itemDto(row, calc),
    description: row.description,
    ownerWay: row.ownerWay,
    notes: row.notes,
    ...contentsOf(row),
    legacySummary: typeof old?.summary === 'string' ? old.summary : null,
    conclusionStale: row.conclusionStale,
    criteria,
    calc,
    queuePosition,
    approvedAt: row.approvedAt?.toISOString() ?? null,
  };
}
