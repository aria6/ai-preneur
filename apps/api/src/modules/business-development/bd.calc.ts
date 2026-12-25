import {
  BD_CAPITAL_VERSIONS,
  BD_PROJECTION_MONTHS,
  BD_SCENARIO_LABELS,
  BD_SCENARIOS,
  BD_TIERS,
  type BdCalc,
  type BdCapitalContent,
  type BdCapitalTotals,
  type BdCapitalVersion,
  type BdCriterionCheck,
  type BdMonth,
  type BdPricingContent,
  type BdProductCalc,
  type BdProjectionContent,
  type BdScenarioAssumption,
  type BdScenarioResult,
  type BdStock,
  type BdCriteria,
} from '@ai-preneur/shared';

/**
 * Business Case arithmetic. The AI supplies assumptions; everything here is plain,
 * deterministic math so the owner sees the same totals every time and an edited
 * assumption changes every number at once.
 */

const round = (value: number) => Math.round(value);

export function capitalTotals(
  capital: BdCapitalContent,
  version: BdCapitalVersion,
): BdCapitalTotals {
  const totals = { capex: 0, monthly: 0, launch: 0 };
  for (const item of capital.items) {
    if (item.owned) continue;
    const qty = version === 'minimal' ? item.minimalQty : item.idealQty;
    const price = version === 'minimal' ? item.minimalPrice : item.idealPrice;
    totals[item.group] += qty * price;
  }
  return {
    capex: round(totals.capex),
    monthly: round(totals.monthly),
    launch: round(totals.launch),
    upfront: round(totals.capex + totals.launch),
  };
}

export function productCalcs(pricing: BdPricingContent): BdProductCalc[] {
  const shareSum = pricing.products.reduce((sum, product) => sum + product.salesShare, 0);
  return pricing.products.map((product) => {
    const hpp = product.costItems.reduce((sum, item) => sum + item.amount, 0);
    const tiers = Object.fromEntries(
      BD_TIERS.map((tier) => {
        const price = product.prices[tier];
        const grossProfit = price - hpp;
        return [
          tier,
          {
            price: round(price),
            grossProfit: round(grossProfit),
            marginPct: price > 0 ? Math.round((grossProfit / price) * 1000) / 10 : null,
          },
        ];
      }),
    ) as BdProductCalc['tiers'];
    return {
      ref: product.ref,
      hpp: round(hpp),
      tiers,
      // No shares filled in: products sell equally.
      share: shareSum > 0 ? product.salesShare / shareSum : 1 / pricing.products.length,
    };
  });
}

export interface BlendedUnit {
  price: number;
  hpp: number;
  /** Part of the HPP paid before the unit is sold. */
  prepaid: number;
}

/** Blended price and HPP of one sold unit (chosen tiers, weighted by sales share). */
export function blendedUnit(pricing: BdPricingContent): BlendedUnit {
  const calcs = productCalcs(pricing);
  let price = 0;
  let hpp = 0;
  let prepaid = 0;
  pricing.products.forEach((product, index) => {
    const calc = calcs[index]!;
    price += calc.share * product.prices[product.chosenTier];
    hpp += calc.share * calc.hpp;
    for (const item of product.costItems) if (item.prepaid) prepaid += calc.share * item.amount;
  });
  return { price, hpp, prepaid };
}

/**
 * Units sold in month m (1-based): start × (1 + growth)^(m−1), capped at the version's
 * ceiling (Ideal capital usually means more capacity).
 */
export function unitsInMonth(
  assumption: BdScenarioAssumption,
  month: number,
  version: BdCapitalVersion,
): number {
  const grown = assumption.startUnits * (1 + assumption.growthPct / 100) ** (month - 1);
  const ceiling =
    version === 'ideal' ? (assumption.maxUnitsIdeal ?? assumption.maxUnits) : assumption.maxUnits;
  const cap = ceiling > 0 ? ceiling : Infinity;
  return Math.max(0, Math.min(cap, grown));
}

/**
 * Money tied up in the goods for one month of sales: at least the minimum order, enough
 * for the time until buyers' money arrives, less what buyers already paid (pre-order).
 */
export function stockValue(
  units: number,
  prepaidPerUnit: number,
  stock: BdStock | null,
  version: BdCapitalVersion,
): number {
  if (!stock) return 0;
  const minBatch = version === 'ideal' ? (stock.minBatchIdeal ?? stock.minBatch) : stock.minBatch;
  const needed = units * stock.cashCycleMonths;
  return prepaidPerUnit * (Math.max(minBatch, needed) - needed * (stock.preorderPct / 100));
}

export function scenarioResult(
  scenario: BdScenarioResult['scenario'],
  assumption: BdScenarioAssumption,
  unit: BlendedUnit,
  stock: BdStock | null,
  totals: BdCapitalTotals,
  version: BdCapitalVersion,
): BdScenarioResult {
  // Goods for a month are paid for at the end of the month before.
  const stockFor = (month: number) =>
    stockValue(unitsInMonth(assumption, month, version), unit.prepaid, stock, version);
  const months: BdMonth[] = [];
  const startCash = -totals.upfront - stockFor(1);
  let operating = 0;
  // Deepest cash need on top of the upfront spend, and the losses that are part of it.
  let deepest = stockFor(1);
  let lossCapital = 0;
  let profitableMonth: number | null = null;
  let paybackMonth: number | null = null;
  let totalProfit = 0;

  for (let month = 1; month <= BD_PROJECTION_MONTHS; month += 1) {
    const units = unitsInMonth(assumption, month, version);
    const revenue = units * unit.price;
    const variableCost = units * unit.hpp;
    const profit = revenue - variableCost - totals.monthly;
    operating += profit;
    totalProfit += profit;
    const stockHeld = stockFor(month + 1);
    const cash = operating - totals.upfront - stockHeld;
    if (stockHeld - operating > deepest) {
      deepest = stockHeld - operating;
      lossCapital = Math.max(0, -operating);
    }
    if (profitableMonth === null && profit >= 0) profitableMonth = month;
    if (paybackMonth === null && cash >= 0) paybackMonth = month;
    months.push({
      month,
      units: Math.round(units * 10) / 10,
      revenue: round(revenue),
      variableCost: round(variableCost),
      fixedCost: totals.monthly,
      profit: round(profit),
      stock: round(stockHeld),
      cash: round(cash),
    });
  }

  // Money to keep the business running (goods + losses) until it pays for itself, plus a
  // month of buffer.
  const workingCapital = round(deepest + totals.monthly);
  return {
    scenario,
    startCash: round(startCash),
    months,
    profitableMonth,
    paybackMonth,
    workingCapital,
    stockCapital: workingCapital - totals.monthly - round(lossCapital),
    lossCapital: round(lossCapital),
    bufferCapital: totals.monthly,
    totalCapital: totals.upfront + workingCapital,
    endMonthlyProfit: months.at(-1)!.profit,
    totalProfit: round(totalProfit),
  };
}

const rupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(round(value))}`;
const monthText = (month: number | null) =>
  month === null ? `belum dalam ${BD_PROJECTION_MONTHS} bulan` : `bulan ke-${month}`;

export function criteriaChecks(
  scenarios: BdScenarioResult[],
  settings: BdCriteria,
): BdCriterionCheck[] {
  const normal = scenarios.find((s) => s.scenario === 'normal')!;
  const pessimistic = scenarios.find((s) => s.scenario === 'pessimistic')!;
  const checks: BdCriterionCheck[] = [
    {
      key: 'payback_normal',
      label: `Balik modal (${BD_SCENARIO_LABELS.normal.toLowerCase()})`,
      target: `≤ ${settings.paybackNormalMaxMonths} bulan`,
      actual: monthText(normal.paybackMonth),
      passed:
        normal.paybackMonth !== null && normal.paybackMonth <= settings.paybackNormalMaxMonths,
    },
    {
      key: 'payback_pessimistic',
      label: `Balik modal (${BD_SCENARIO_LABELS.pessimistic.toLowerCase()})`,
      target: `≤ ${settings.paybackPessimisticMaxMonths} bulan`,
      actual: monthText(pessimistic.paybackMonth),
      passed:
        pessimistic.paybackMonth !== null &&
        pessimistic.paybackMonth <= settings.paybackPessimisticMaxMonths,
    },
  ];
  if (settings.maxCapital !== null)
    checks.push({
      key: 'capital',
      label: 'Total modal (normal)',
      target: `≤ ${rupiah(settings.maxCapital)}`,
      actual: rupiah(normal.totalCapital),
      passed: normal.totalCapital <= settings.maxCapital,
    });
  if (settings.targetMonthlyProfit !== null)
    checks.push({
      key: 'profit',
      label: `Laba bulanan bulan ke-${BD_PROJECTION_MONTHS} (normal)`,
      target: `≥ ${rupiah(settings.targetMonthlyProfit)}`,
      actual: rupiah(normal.endMonthlyProfit),
      passed: normal.endMonthlyProfit >= settings.targetMonthlyProfit,
    });
  return checks;
}

/**
 * Highest average HPP that still passes both payback criteria: the owner's safety margin
 * while costs are estimates. A higher HPP is assumed to come from the prepaid part
 * (materials, production) when there is stock, so it also raises the stock money.
 */
function maxPassingHpp(
  projection: BdProjectionContent,
  unit: BlendedUnit,
  stock: BdStock | null,
  totals: BdCapitalTotals,
  version: BdCapitalVersion,
  criteria: BdCriteria,
): number | null {
  const passes = (hpp: number) => {
    const changed = { ...unit, hpp, prepaid: Math.max(0, unit.prepaid + hpp - unit.hpp) };
    const payback = (scenario: 'normal' | 'pessimistic') =>
      scenarioResult(scenario, projection.scenarios[scenario], changed, stock, totals, version)
        .paybackMonth ?? Infinity;
    return (
      payback('normal') <= criteria.paybackNormalMaxMonths &&
      payback('pessimistic') <= criteria.paybackPessimisticMaxMonths
    );
  };
  if (!passes(0)) return null;
  let low = 0;
  let high = Math.ceil(unit.price);
  if (passes(high)) return high;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (passes(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** Everything that can be computed from the stages written so far, for one capital version. */
export function computeCase(
  values: {
    capital: BdCapitalContent | null;
    pricing: BdPricingContent | null;
    projection: BdProjectionContent | null;
    capitalVersion: BdCapitalVersion;
  },
  criteria: BdCriteria,
): BdCalc {
  const capital = values.capital
    ? (Object.fromEntries(
        BD_CAPITAL_VERSIONS.map((version) => [version, capitalTotals(values.capital!, version)]),
      ) as NonNullable<BdCalc['capital']>)
    : null;
  const products = values.pricing ? productCalcs(values.pricing) : null;
  const unit = values.pricing ? blendedUnit(values.pricing) : null;
  const stock = values.pricing?.stock ?? null;
  const version = values.capitalVersion;
  const scenarios =
    capital && unit && values.projection
      ? BD_SCENARIOS.map((scenario) =>
          scenarioResult(
            scenario,
            values.projection!.scenarios[scenario],
            unit,
            stock,
            capital[version],
            version,
          ),
        )
      : null;
  return {
    capital,
    products,
    unit: unit
      ? { price: round(unit.price), hpp: round(unit.hpp), prepaid: round(unit.prepaid) }
      : null,
    maxHpp:
      capital && unit && values.projection
        ? maxPassingHpp(values.projection, unit, stock, capital[version], version, criteria)
        : null,
    scenarios,
    criteria: scenarios ? criteriaChecks(scenarios, criteria) : null,
  };
}
