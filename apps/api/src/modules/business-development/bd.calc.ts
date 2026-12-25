import {
  BD_CAREFUL_SOLD_PCT,
  BD_SOLD_STEPS,
  type BdCalc,
  type BdConclusionContent,
  type BdCriteria,
  type BdCriterionCheck,
  type BdMarketContent,
  type BdOption,
  type BdPlanContent,
  type BdSale,
  type BdVerdict,
  type BdWay,
  type BdWayCalc,
} from '@ai-preneur/shared';

/**
 * Cek Proyeksi arithmetic: one round of the business, for every way to run it × every way
 * to sell. The AI supplies prices and quantities; totals and the verdict are plain,
 * deterministic math, so an edited number changes everything at once.
 */

const round = (value: number) => Math.round(value);
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
/** Whole units needed; tolerates floating point noise just above an integer. */
const unitsUp = (value: number) => Math.ceil(value - 1e-9);

/** An unconfirmed cost at least this share of a round's money is asked about first (%). */
const CONFIRM_SHARE_PCT = 15;
const DAYS_PER_MONTH = 30;

const rupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(round(value))}`;
const decimal = (value: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value);

function wayTotals(way: BdWay) {
  const totals = { cycle: 0, once: 0 };
  for (const cost of way.costs) {
    if (cost.owned || cost.group === 'optional') continue;
    totals[cost.group] += cost.qty * cost.price;
  }
  return totals;
}

export function wayCalc(way: BdWay): BdWayCalc {
  const { cycle, once } = wayTotals(way);
  const firstOut = cycle + once;
  return {
    ref: way.ref,
    cycle: round(cycle),
    once: round(once),
    firstOut: round(firstOut),
    unitCost: round(cycle / way.output),
    toConfirm: way.costs
      .filter((cost) => !cost.owned && cost.group !== 'optional' && cost.source === 'estimate')
      .map((cost) => ({
        name: cost.name,
        sharePct: firstOut > 0 ? round(((cost.qty * cost.price) / firstOut) * 100) : 0,
      }))
      .filter((cost) => cost.sharePct >= CONFIRM_SHARE_PCT)
      .toSorted((a, b) => b.sharePct - a.sharePct),
  };
}

function marketPrices(market: BdMarketContent): BdCalc['marketPrices'] {
  const prices = market.competitors
    .map((competitor) => competitor.price)
    .filter((price) => price > 0)
    .toSorted((a, b) => a - b);
  if (prices.length === 0) return null;
  const middle = prices.length / 2;
  const median =
    prices.length % 2 === 1
      ? prices[Math.floor(middle)]!
      : (prices[middle - 1]! + prices[middle]!) / 2;
  return { min: prices[0]!, median: round(median), max: prices.at(-1)! };
}

export function optionCalc(
  way: BdWay,
  sale: BdSale,
  prices: BdCalc['marketPrices'],
  criteria: BdCriteria,
): BdOption {
  const { cycle, once } = wayTotals(way);
  const unitCost = cycle / way.output;
  const feeShare = sale.feePct / 100;
  const net = sale.price * (1 - feeShare) - sale.feePerUnit;
  const profitPerUnit = net - unitCost;

  const breakEvenPct = net > 0 ? (cycle / (net * way.output)) * 100 : null;
  const outcomes = BD_SOLD_STEPS.map((soldPct) => {
    const soldUnits = Math.floor((way.output * soldPct) / 100 + 1e-9);
    const received = soldUnits * net;
    return {
      soldPct,
      soldUnits,
      received: round(received),
      profit: round(received - cycle),
      firstProfit: round(received - cycle - once),
    };
  });
  const carefulProfit = way.output * (BD_CAREFUL_SOLD_PCT / 100) * net - cycle;
  const recoverMonths =
    once <= 0
      ? 0
      : carefulProfit > 0
        ? ((once / carefulProfit) * way.cycleDays) / DAYS_PER_MONTH
        : null;

  const target = criteria.targetMonthlyProfit;
  const targetUnits = target && profitPerUnit > 0 ? unitsUp(target / profitPerUnit) : null;

  const checks: BdCriterionCheck[] = [
    {
      key: 'unit_profit',
      label: 'Untung per unit setelah semua potongan',
      target: '> Rp 0',
      actual: rupiah(profitPerUnit),
      passed: profitPerUnit > 0,
    },
    {
      key: 'break_even',
      label: 'Biaya satu putaran kembali',
      target: `saat laku ≤ ${criteria.maxBreakEvenPct}%`,
      actual:
        breakEvenPct === null || breakEvenPct > 100
          ? 'tidak kembali walau habis'
          : `saat laku ${decimal(breakEvenPct)}%`,
      passed: breakEvenPct !== null && breakEvenPct <= criteria.maxBreakEvenPct,
    },
    {
      key: 'market',
      label: 'Harga jual dibanding pesaing',
      target: prices ? `≤ ${rupiah(prices.max)} (pesaing termahal)` : 'ada harga pembanding',
      actual: prices ? rupiah(sale.price) : 'belum ada harga pesaing',
      passed: prices !== null && sale.price <= prices.max,
    },
  ];
  if (once > 0)
    checks.push({
      key: 'recover',
      label: `Biaya awal kembali (kalau tiap putaran laku ${BD_CAREFUL_SOLD_PCT}%)`,
      target: `≤ ${criteria.maxRecoverMonths} bulan`,
      actual: recoverMonths === null ? 'tidak kembali' : `${decimal(recoverMonths)} bulan`,
      passed: recoverMonths !== null && recoverMonths <= criteria.maxRecoverMonths,
    });
  if (criteria.maxCapital !== null)
    checks.push({
      key: 'capital',
      label: 'Uang keluar putaran pertama',
      target: `≤ ${rupiah(criteria.maxCapital)}`,
      actual: rupiah(cycle + once),
      passed: cycle + once <= criteria.maxCapital,
    });

  return {
    way: way.ref,
    sale: sale.ref,
    netPerUnit: round(net),
    profitPerUnit: round(profitPerUnit),
    marginPct: sale.price > 0 ? oneDecimal((profitPerUnit / sale.price) * 100) : null,
    minPrice: Math.ceil((unitCost + sale.feePerUnit) / (1 - feeShare) - 1e-6),
    breakEvenUnits: net > 0 ? unitsUp(cycle / net) : null,
    breakEvenPct: breakEvenPct === null ? null : oneDecimal(breakEvenPct),
    firstBreakEvenUnits: net > 0 ? unitsUp((cycle + once) / net) : null,
    recoverMonths: recoverMonths === null ? null : oneDecimal(recoverMonths),
    outcomes,
    target:
      targetUnits === null
        ? null
        : { units: targetUnits, rounds: oneDecimal(targetUnits / way.output) },
    checks,
    verdict: optionVerdict(checks),
  };
}

/** Losing on every unit = stop; every limit met = go; otherwise something must change. */
function optionVerdict(checks: readonly BdCriterionCheck[]): BdVerdict {
  if (checks.some((check) => check.key === 'unit_profit' && !check.passed)) return 'stop';
  return checks.every((check) => check.passed) ? 'go' : 'pivot';
}

const VERDICT_RANK: Record<BdVerdict, number> = { go: 2, pivot: 1, stop: 0 };

/** Better verdict first, then more limits met, then the lower share to break even. */
function better(a: BdOption, b: BdOption): number {
  const passed = (option: BdOption) => option.checks.filter((check) => check.passed).length;
  return (
    VERDICT_RANK[b.verdict] - VERDICT_RANK[a.verdict] ||
    passed(b) - passed(a) ||
    (a.breakEvenPct ?? Infinity) - (b.breakEvenPct ?? Infinity)
  );
}

export function computeCase(
  plan: BdPlanContent,
  market: BdMarketContent,
  criteria: BdCriteria,
  /** The AI's advice; kept unless another combination has a better verdict. */
  conclusion: Pick<BdConclusionContent, 'way' | 'sale' | 'blocker'> | null,
): BdCalc {
  const prices = marketPrices(market);
  const options = plan.ways.flatMap((way) =>
    market.sales.map((sale) => optionCalc(way, sale, prices, criteria)),
  );
  const best = options.toSorted(better)[0]!;
  const advised = conclusion
    ? options.find((o) => o.way === conclusion.way && o.sale === conclusion.sale)
    : undefined;
  const chosen = advised && advised.verdict === best.verdict ? advised : best;
  return {
    ways: plan.ways.map(wayCalc),
    options,
    marketPrices: prices,
    recommended: {
      way: chosen.way,
      sale: chosen.sale,
      verdict: conclusion?.blocker ? 'stop' : chosen.verdict,
    },
  };
}
