import { BD_SCENARIO_LABELS, type BdScenarioResult } from '@ai-preneur/shared';
import { useState } from 'react';

import { rupiah, rupiahShort, SCENARIO_COLORS } from './bd-ui';

const W = 640;
const H = 240;
const PAD = { top: 12, right: 76, bottom: 26, left: 64 };

/** Month 0 = the upfront spend, before the first sale. */
const pointsOf = (s: BdScenarioResult) => [
  [0, s.months[0]!.cash - s.months[0]!.profit] as const,
  ...s.months.map((m) => [m.month, m.cash] as const),
];

function niceStep(range: number): number {
  const raw = range / 4;
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return ([1, 2, 5, 10].find((f) => f * magnitude >= raw) ?? 10) * magnitude;
}

/**
 * Cumulative cash per month for the three scenarios (one axis, Rupiah). Below zero =
 * the money still tied up in the business; crossing zero = balik modal. Crosshair +
 * tooltip on hover; the monthly table next to it carries the same numbers.
 */
export function CashChart({ scenarios }: { scenarios: readonly BdScenarioResult[] }) {
  const [active, setActive] = useState<number | null>(null);
  const months = scenarios[0]?.months.length ?? 0;
  if (months === 0) return null;
  const values = scenarios.flatMap((s) => [
    s.months[0]!.cash - s.months[0]!.profit,
    ...s.months.map((m) => m.cash),
  ]);
  const step = niceStep(Math.max(...values, 0) - Math.min(...values, 0));
  const min = Math.floor(Math.min(...values, 0) / step) * step;
  const max = Math.ceil(Math.max(...values, 0) / step) * step || step;
  const x = (month: number) => PAD.left + (month / months) * (W - PAD.left - PAD.right);
  const y = (value: number) => PAD.top + ((max - value) / (max - min)) * (H - PAD.top - PAD.bottom);
  const ticks: number[] = [];
  for (let v = min; v <= max + 1; v += step) ticks.push(v);
  // End labels, nudged apart so they never overlap.
  const ends = scenarios
    .map((s) => ({ s, y: y(s.months.at(-1)!.cash) }))
    .toSorted((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i += 1) ends[i]!.y = Math.max(ends[i]!.y, ends[i - 1]!.y + 14);

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {scenarios.map((s) => (
          <span key={s.scenario} className="inline-flex items-center gap-1.5">
            <span
              className="h-0.5 w-4 rounded"
              style={{ background: SCENARIO_COLORS[s.scenario] }}
            />
            {BD_SCENARIO_LABELS[s.scenario]}
          </span>
        ))}
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label="Grafik kas kumulatif per bulan untuk tiga skenario"
          onMouseLeave={() => setActive(null)}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? 'stroke-slate-400' : 'stroke-slate-100'}
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y(tick) + 4}
                textAnchor="end"
                className="fill-slate-500 text-[11px]"
              >
                {rupiahShort(tick)}
              </text>
            </g>
          ))}
          {[0, 6, 12, 18, 24]
            .filter((m) => m <= months)
            .map((m) => (
              <text
                key={m}
                x={x(m)}
                y={H - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[11px]"
              >
                {m === 0 ? 'Awal' : `Bln ${m}`}
              </text>
            ))}
          {scenarios.map((s) => (
            <polyline
              key={s.scenario}
              fill="none"
              stroke={SCENARIO_COLORS[s.scenario]}
              strokeWidth={2}
              strokeLinejoin="round"
              points={pointsOf(s)
                .map(([m, v]) => `${x(m)},${y(v)}`)
                .join(' ')}
            />
          ))}
          {ends.map(({ s, y: labelY }) => (
            <text
              key={s.scenario}
              x={W - PAD.right + 6}
              y={labelY + 4}
              className="fill-slate-700 text-[11px]"
            >
              {BD_SCENARIO_LABELS[s.scenario]}
            </text>
          ))}
          {active !== null && (
            <>
              <line
                x1={x(active)}
                x2={x(active)}
                y1={PAD.top}
                y2={H - PAD.bottom}
                className="stroke-slate-300"
                strokeWidth={1}
              />
              {scenarios.map((s) => (
                <circle
                  key={s.scenario}
                  cx={x(active)}
                  cy={y(s.months[active - 1]!.cash)}
                  r={4}
                  fill={SCENARIO_COLORS[s.scenario]}
                  stroke="white"
                  strokeWidth={2}
                />
              ))}
            </>
          )}
          {Array.from({ length: months }, (_, i) => i + 1).map((m) => (
            <rect
              key={m}
              x={x(m - 0.5)}
              y={PAD.top}
              width={x(1) - x(0)}
              height={H - PAD.top - PAD.bottom}
              fill="transparent"
              onMouseEnter={() => setActive(m)}
            />
          ))}
        </svg>
        {active !== null && (
          <div
            className="pointer-events-none absolute top-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md"
            style={
              x(active) > W / 2
                ? { right: `${((W - x(active)) / W) * 100 + 2}%` }
                : { left: `${(x(active) / W) * 100 + 2}%` }
            }
          >
            <p className="mb-1 font-medium text-slate-900">Bulan ke-{active} · kas kumulatif</p>
            {scenarios.map((s) => (
              <p key={s.scenario} className="flex items-center gap-1.5 text-slate-700 tabular-nums">
                <span
                  className="size-2 rounded-full"
                  style={{ background: SCENARIO_COLORS[s.scenario] }}
                />
                {BD_SCENARIO_LABELS[s.scenario]}: {rupiah(s.months[active - 1]!.cash)}
              </p>
            ))}
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Garis di bawah nol = uang yang masih tertanam di bisnis. Saat garis melewati nol, modal
        sudah kembali.
      </p>
    </div>
  );
}
