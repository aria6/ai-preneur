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

/** Blended price and HPP of one sold unit (chosen tiers, weighted by sales share). */
export function blendedUnit(pricing: BdPricingContent): { price: number; hpp: number } {
  const calcs = productCalcs(pricing);
  let price = 0;
  let hpp = 0;
  pricing.products.forEach((product, index) => {
    const calc = calcs[index]!;
    price += calc.share * product.prices[product.chosenTier];
    hpp += calc.share * calc.hpp;
  });
  return { price, hpp };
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

export function scenarioResult(
  scenario: BdScenarioResult['scenario'],
  assumption: BdScenarioAssumption,
  unit: { price: number; hpp: number },
  totals: BdCapitalTotals,
  version: BdCapitalVersion,
): BdScenarioResult {
  const months: BdMonth[] = [];
  let cash = -totals.upfront;
  let operating = 0;
  let deepest = 0;
  let profitableMonth: number | null = null;
  let paybackMonth: number | null = null;
  let totalProfit = 0;

  for (let month = 1; month <= BD_PROJECTION_MONTHS; month += 1) {
    const units = unitsInMonth(assumption, month, version);
    const revenue = units * unit.price;
    const variableCost = units * unit.hpp;
    const profit = revenue - variableCost - totals.monthly;
    cash += profit;
    operating += profit;
    totalProfit += profit;
    deepest = Math.min(deepest, operating);
    if (profitableMonth === null && profit >= 0) profitableMonth = month;
    if (paybackMonth === null && cash >= 0) paybackMonth = month;
    months.push({
      month,
      units: Math.round(units * 10) / 10,
      revenue: round(revenue),
      variableCost: round(variableCost),
      fixedCost: totals.monthly,
      profit: round(profit),
      cash: round(cash),
    });
  }

  // Money to keep the business running until it pays for itself, plus a month of buffer.
  const workingCapital = round(-deepest + totals.monthly);
  return {
    scenario,
    months,
    profitableMonth,
    paybackMonth,
    workingCapital,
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
  const scenarios =
    capital && unit && values.projection
      ? BD_SCENARIOS.map((scenario) =>
          scenarioResult(
            scenario,
            values.projection!.scenarios[scenario],
            unit,
            capital[values.capitalVersion],
            values.capitalVersion,
          ),
        )
      : null;
  return {
    capital,
    products,
    unit: unit ? { price: round(unit.price), hpp: round(unit.hpp) } : null,
    scenarios,
    criteria: scenarios ? criteriaChecks(scenarios, criteria) : null,
  };
}
