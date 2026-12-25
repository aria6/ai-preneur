import type { BdCaseRow } from '@ai-preneur/database';
import {
  criteriaOf,
  type BdCapitalContent,
  type BdCapitalVersion,
  type BdCaseDto,
  type BdCaseItemDto,
  type BdConclusionContent,
  type BdCriteria,
  type BdModelContent,
  type BdPricingContent,
  type BdProjectionContent,
  type BdSettings,
} from '@ai-preneur/shared';

import { splitUnit, type BdDraft } from './ai/bd-prompts.js';
import { computeCase } from './bd.calc.js';

/** Older cases: unit written as a sentence, no note — shown short with the rest as note. */
function normalizedProjection(projection: BdProjectionContent | null): BdProjectionContent | null {
  if (!projection) return null;
  return { ...projection, ...splitUnit(projection.unitLabel, projection.unitNote ?? '') };
}

/** Older cases: no stock settings, no "paid before sold" marks (numbers stay the same). */
function normalizedPricing(pricing: BdPricingContent | null): BdPricingContent | null {
  if (!pricing) return null;
  return {
    ...pricing,
    stock: pricing.stock ?? null,
    products: pricing.products.map((product) => ({
      ...product,
      costItems: product.costItems.map((item) => ({ ...item, prepaid: item.prepaid ?? false })),
    })),
  };
}

export function contentsOf(row: BdCaseRow) {
  return {
    model: (row.model as BdModelContent | null) ?? null,
    capital: (row.capital as BdCapitalContent | null) ?? null,
    pricing: normalizedPricing(row.pricing as BdPricingContent | null),
    projection: normalizedProjection(row.projection as BdProjectionContent | null),
    conclusion: (row.conclusion as BdConclusionContent | null) ?? null,
  };
}

/** The four drafted sections, or null when the draft is not complete. */
export function draftOf(row: BdCaseRow): BdDraft | null {
  const { model, capital, pricing, projection } = contentsOf(row);
  return model && capital && pricing && projection ? { model, capital, pricing, projection } : null;
}

/** The case's own Kriteria Proyeksi (older rows: the current defaults). */
export function criteriaOfRow(row: BdCaseRow, settings: BdSettings): BdCriteria {
  return (row.criteria as BdCriteria | null) ?? criteriaOf(settings);
}

export function calcOf(row: BdCaseRow, criteria: BdCriteria, capitalVersion: BdCapitalVersion) {
  const { capital, pricing, projection } = contentsOf(row);
  return computeCase({ capital, pricing, projection, capitalVersion }, criteria);
}

/** The capital version the conclusion recommends (Minimal until there is one). */
export const recommendedVersion = (row: BdCaseRow): BdCapitalVersion =>
  contentsOf(row).conclusion?.recommendedVersion ?? 'minimal';

export function toItemDto(row: BdCaseRow, settings: BdSettings): BdCaseItemDto {
  const version = recommendedVersion(row);
  const normal =
    calcOf(row, criteriaOfRow(row, settings), version).scenarios?.find(
      (s) => s.scenario === 'normal',
    ) ?? null;
  return {
    id: row.id,
    title: row.title,
    source: row.source,
    bankIdeaId: row.bankIdeaId,
    status: row.status,
    verdict: contentsOf(row).conclusion?.verdict ?? null,
    phase: row.phase,
    capitalVersion: version,
    errorMessage: row.errorMessage,
    startedAt: row.startedAt?.toISOString() ?? null,
    paybackMonth: normal?.paybackMonth ?? null,
    totalCapital: normal?.totalCapital ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCaseDto(
  row: BdCaseRow,
  settings: BdSettings,
  queuePosition: number | null,
): BdCaseDto {
  const criteria = criteriaOfRow(row, settings);
  return {
    ...toItemDto(row, settings),
    description: row.description,
    notes: row.notes,
    ...contentsOf(row),
    conclusionStale: row.conclusionStale,
    criteria,
    calcByVersion: {
      minimal: calcOf(row, criteria, 'minimal'),
      ideal: calcOf(row, criteria, 'ideal'),
    },
    queuePosition,
    approvedAt: row.approvedAt?.toISOString() ?? null,
  };
}
