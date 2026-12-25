import {
  BD_CAPITAL_GROUP_LABELS,
  BD_CAPITAL_GROUPS,
  BD_CAPITAL_VERSION_LABELS,
  BD_CAPITAL_VERSIONS,
  BD_PRICE_SOURCE_LABELS,
  BD_PRICING_BASIS_LABELS,
  BD_PRICING_MODEL_LABELS,
  BD_RISK_LEVEL_LABELS,
  BD_SCENARIO_LABELS,
  BD_SCENARIOS,
  BD_TIER_LABELS,
  BD_TIERS,
  type BdCalc,
  type BdCapitalContent,
  type BdCapitalVersion,
  type BdConclusionContent,
  type BdModelContent,
  type BdPricingContent,
  type BdProjectionContent,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Badge } from '../../components/ui/feedback';
import { cn } from '../../lib/cn';
import { Field } from '../pm-hq/pm-ui';
import { CashChart } from './CashChart';
import {
  Lines,
  monthText,
  numberText,
  rupiah,
  SCENARIO_COLORS,
  SourceList,
  Stat,
  VerdictBadge,
} from './bd-ui';

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-2">
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    {children}
  </section>
);

// ---- 1. Model ---------------------------------------------------------------------------

export function ModelView({
  model,
  calc,
  actions,
}: {
  model: BdModelContent;
  calc: BdCalc;
  /** Shown at the right of the Daftar/Canvas switch (e.g. the Ubah button). */
  actions?: React.ReactNode;
}) {
  const [view, setView] = useState<'list' | 'canvas'>('list');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex rounded-lg border border-slate-300 bg-white p-0.5"
          role="group"
          aria-label="Tampilan model bisnis"
        >
          {(
            [
              ['list', 'Daftar'],
              ['canvas', 'Canvas'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className={cn(
                'inline-flex h-7 items-center rounded-md px-3 text-xs',
                view === key
                  ? 'bg-primary-600 font-medium text-white'
                  : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {actions}
      </div>
      {view === 'list' ? <ModelList model={model} /> : <ModelCanvas model={model} calc={calc} />}
    </div>
  );
}

function ModelList({ model }: { model: BdModelContent }) {
  const vp = model.valueProposition;
  return (
    <div className="space-y-5">
      <p className="text-sm whitespace-pre-line text-slate-700">{model.summary}</p>
      <Section title="Value proposition">
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label="Masalah pembeli">{vp.problem || '—'}</Field>
          <Field label="Yang dijual">{vp.solution || '—'}</Field>
          <Field label="Kenapa pembeli memilih ini">{vp.whyChooseUs || '—'}</Field>
          <Field label="Alternatif yang dipakai sekarang">{vp.alternatives || '—'}</Field>
        </dl>
      </Section>
      <Section title="Siapa yang membayar">
        <ul className="space-y-2">
          {model.customers.map((c, i) => (
            <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800">{c.segment}</span>
              {c.description && <span className="block text-slate-600">{c.description}</span>}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Produk / paket">
        <ul className="space-y-2">
          {model.offers.map((o, i) => (
            <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800">{o.name}</span>
              {o.unit && <span className="text-slate-500"> · {o.unit}</span>}
              {o.description && <span className="block text-slate-600">{o.description}</span>}
            </li>
          ))}
        </ul>
      </Section>
      <div className="grid gap-5 sm:grid-cols-2">
        <Section title="Saluran jual">
          <Lines items={model.channels} />
        </Section>
        <Section title="Sumber pendapatan">
          <Lines items={model.revenueStreams} />
        </Section>
        <Section title="Mitra yang dibutuhkan">
          <Lines items={model.partners} />
        </Section>
        <Section title="Kegiatan utama">
          <Lines items={model.keyActivities} />
        </Section>
        <Section title="Sumber daya utama">
          <Lines items={model.keyResources} />
        </Section>
        <Section title="Hubungan dengan pembeli">
          <Lines items={model.customerRelationships} />
        </Section>
        <Section title="Risiko utama">
          <Lines items={model.keyRisks} />
        </Section>
      </div>
      <Section title="Asumsi (koreksi kalau salah)">
        <Lines items={model.assumptions} />
      </Section>
      <SourceList sources={model.sources} />
    </div>
  );
}

function CanvasBox({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn('rounded-lg border border-slate-200 bg-white p-3', className)}>
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h3>
      <div className="text-sm">{children}</div>
    </section>
  );
}

/** The classic 9-block Business Model Canvas, from the same data (costs from the numbers). */
function ModelCanvas({ model, calc }: { model: BdModelContent; calc: BdCalc }) {
  const capital = calc.capital;
  const vp = model.valueProposition;
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[880px] grid-cols-5 gap-2">
        <CanvasBox title="Key Partners" className="row-span-2">
          <Lines items={model.partners} />
        </CanvasBox>
        <CanvasBox title="Key Activities">
          <Lines items={model.keyActivities} />
        </CanvasBox>
        <CanvasBox title="Value Propositions" className="row-span-2">
          <div className="space-y-2 text-slate-700">
            {vp.solution && <p>{vp.solution}</p>}
            {vp.whyChooseUs && <p className="text-slate-600">{vp.whyChooseUs}</p>}
            {model.offers.length > 0 && (
              <Lines items={model.offers.map((o) => (o.unit ? `${o.name} (${o.unit})` : o.name))} />
            )}
          </div>
        </CanvasBox>
        <CanvasBox title="Customer Relationships">
          <Lines items={model.customerRelationships} />
        </CanvasBox>
        <CanvasBox title="Customer Segments" className="row-span-2">
          <Lines items={model.customers.map((c) => c.segment)} />
        </CanvasBox>
        <CanvasBox title="Key Resources">
          <Lines items={model.keyResources} />
        </CanvasBox>
        <CanvasBox title="Channels">
          <Lines items={model.channels} />
        </CanvasBox>
        <CanvasBox title="Cost Structure" className="col-span-2">
          {capital ? (
            <ul className="space-y-0.5 text-slate-700 tabular-nums">
              <li>
                Peralatan & setup: {rupiah(capital.minimal.capex)} (minimal) ·{' '}
                {rupiah(capital.ideal.capex)} (menengah)
              </li>
              <li>
                Biaya tetap: {rupiah(capital.minimal.monthly)}–{rupiah(capital.ideal.monthly)} per
                bulan
              </li>
              {calc.unit && <li>HPP rata-rata: {rupiah(calc.unit.hpp)} per unit</li>}
            </ul>
          ) : (
            <p className="text-slate-400">—</p>
          )}
        </CanvasBox>
        <CanvasBox title="Revenue Streams" className="col-span-3">
          <Lines items={model.revenueStreams} />
          {calc.unit && (
            <p className="mt-1 text-slate-600 tabular-nums">
              Harga rata-rata {rupiah(calc.unit.price)} per unit · untung kotor{' '}
              {rupiah(calc.unit.price - calc.unit.hpp)}
            </p>
          )}
        </CanvasBox>
      </div>
    </div>
  );
}

// ---- 2. Capital -------------------------------------------------------------------------

export function CapitalView({
  capital,
  calc,
  version,
}: {
  capital: BdCapitalContent;
  calc: BdCalc;
  version: BdCapitalVersion;
}) {
  const totals = calc.capital;
  return (
    <div className="space-y-5">
      {capital.summary && <p className="text-sm text-slate-700">{capital.summary}</p>}
      {totals && (
        <div className="grid gap-3 sm:grid-cols-2">
          {BD_CAPITAL_VERSIONS.map((v) => (
            <div
              key={v}
              className={cn(
                'rounded-lg border p-3',
                v === version ? 'border-primary-300 bg-primary-50/40' : 'border-slate-200',
              )}
            >
              <p className="flex items-center justify-between text-sm font-semibold text-slate-900">
                Versi {BD_CAPITAL_VERSION_LABELS[v]}
                {v === version && <Badge color="violet">Dipakai proyeksi</Badge>}
              </p>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Peralatan & setup</dt>
                  <dd className="tabular-nums">{rupiah(totals[v].capex)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Peluncuran</dt>
                  <dd className="tabular-nums">{rupiah(totals[v].launch)}</dd>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1 font-semibold">
                  <dt>Modal awal</dt>
                  <dd className="tabular-nums">{rupiah(totals[v].upfront)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Biaya tetap per bulan</dt>
                  <dd className="tabular-nums">{rupiah(totals[v].monthly)}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">
        Modal awal belum termasuk modal kerja (biaya berjalan sampai bisnis untung) — itu dihitung
        di tahap Proyeksi.
      </p>
      {BD_CAPITAL_GROUPS.map((group) => {
        const items = capital.items.filter((item) => item.group === group);
        if (items.length === 0) return null;
        return (
          <Section key={group} title={BD_CAPITAL_GROUP_LABELS[group]}>
            <div className="overflow-x-auto">
              {/* Fixed columns so the three groups' tables line up. */}
              <table className="w-full min-w-[640px] table-fixed text-sm">
                <colgroup>
                  <col />
                  <col className="w-40" />
                  <col className="w-40" />
                  <col className="w-32" />
                </colgroup>
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-1.5 pr-2 font-medium">Kebutuhan</th>
                    <th className="px-2 py-1.5 text-right font-medium">Minimal</th>
                    <th className="px-2 py-1.5 text-right font-medium">
                      {BD_CAPITAL_VERSION_LABELS.ideal}
                    </th>
                    <th className="py-1.5 pl-2 font-medium">Sumber harga</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.ref} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-2">
                        <span
                          className={cn(
                            'font-medium',
                            item.owned ? 'text-slate-400 line-through' : 'text-slate-800',
                          )}
                        >
                          {item.name}
                        </span>
                        {item.owned && <Badge color="green">Sudah dimiliki</Badge>}
                        {item.note && (
                          <span className="block text-xs text-slate-500">{item.note}</span>
                        )}
                      </td>
                      {(['minimal', 'ideal'] as const).map((v) => {
                        const qty = v === 'minimal' ? item.minimalQty : item.idealQty;
                        const price = v === 'minimal' ? item.minimalPrice : item.idealPrice;
                        return (
                          <td
                            key={v}
                            className="px-2 py-2 text-right whitespace-nowrap tabular-nums"
                          >
                            {qty === 0 ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <>
                                {rupiah(qty * price)}
                                <span className="block text-xs text-slate-500">
                                  {numberText(qty)} {item.unit} × {rupiah(price)}
                                </span>
                              </>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2 pl-2 text-xs text-slate-500">
                        {item.sourceUrl ? (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary-700 hover:underline"
                          >
                            {BD_PRICE_SOURCE_LABELS[item.source]}
                          </a>
                        ) : (
                          BD_PRICE_SOURCE_LABELS[item.source]
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        );
      })}
      <SourceList sources={capital.sources} />
    </div>
  );
}

// ---- 3. Pricing -------------------------------------------------------------------------

export function PricingView({
  pricing,
  calc,
  version,
}: {
  pricing: BdPricingContent;
  calc: BdCalc;
  version: BdCapitalVersion;
}) {
  const stock = pricing.stock;
  return (
    <div className="space-y-5">
      {pricing.summary && <p className="text-sm text-slate-700">{pricing.summary}</p>}
      <dl className="grid gap-3 sm:grid-cols-2">
        <Field label="Model harga">{BD_PRICING_MODEL_LABELS[pricing.model]}</Field>
        <Field label="Dasar penentuan harga">{BD_PRICING_BASIS_LABELS[pricing.basis]}</Field>
      </dl>
      {pricing.reasoning && (
        <p className="text-sm whitespace-pre-line text-slate-700">{pricing.reasoning}</p>
      )}
      {calc.unit && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Harga rata-rata per unit" value={rupiah(calc.unit.price)} />
          <Stat label="HPP rata-rata per unit" value={rupiah(calc.unit.hpp)} />
          <Stat
            label="Untung kotor per unit"
            value={rupiah(calc.unit.price - calc.unit.hpp)}
            hint={
              calc.unit.price > 0
                ? `Margin ${numberText(((calc.unit.price - calc.unit.hpp) / calc.unit.price) * 100)}% dari harga jual`
                : undefined
            }
            tone={calc.unit.price - calc.unit.hpp > 0 ? 'good' : 'bad'}
          />
          {calc.scenarios && (
            <Stat
              label="Batas aman HPP"
              value={calc.maxHpp === null ? '—' : rupiah(calc.maxHpp)}
              hint={
                calc.maxHpp === null
                  ? 'Target balik modal tidak tercapai berapa pun HPP-nya'
                  : calc.maxHpp >= calc.unit.hpp
                    ? 'HPP rata-rata tertinggi agar target balik modal tetap lolos'
                    : `HPP harus turun ${rupiah(calc.unit.hpp - calc.maxHpp)} agar target balik modal lolos`
              }
              tone={calc.maxHpp !== null && calc.maxHpp >= calc.unit.hpp ? 'good' : 'bad'}
            />
          )}
        </div>
      )}
      {stock && calc.unit && (
        <Section title="Stok sebelum laku">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Minimum produksi">
              {numberText(
                version === 'ideal' ? (stock.minBatchIdeal ?? stock.minBatch) : stock.minBatch,
              )}{' '}
              unit
            </Field>
            <Field label="Dibayar di depan per unit">{rupiah(calc.unit.prepaid)}</Field>
            <Field label="Pre-order dibayar lunas">{numberText(stock.preorderPct)}%</Field>
            <Field label="Lama uang kembali">{numberText(stock.cashCycleMonths)} bulan</Field>
          </dl>
        </Section>
      )}
      {pricing.products.map((product) => {
        const pc = calc.products?.find((p) => p.ref === product.ref);
        return (
          <div key={product.ref} className="space-y-3 rounded-lg border border-slate-200 p-3">
            <p className="text-sm">
              <span className="font-semibold text-slate-900">{product.name}</span>
              {product.unit && <span className="text-slate-500"> · {product.unit}</span>}
              {pc && (
                <span className="text-slate-500"> · {numberText(pc.share * 100)}% penjualan</span>
              )}
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {BD_TIERS.map((tier) => {
                const t = pc?.tiers[tier];
                return (
                  <div
                    key={tier}
                    className={cn(
                      'rounded-lg px-3 py-2 text-sm',
                      tier === product.chosenTier
                        ? 'bg-primary-50 ring-1 ring-primary-200'
                        : 'bg-slate-50',
                    )}
                  >
                    <p className="flex items-center justify-between text-xs text-slate-500">
                      {BD_TIER_LABELS[tier]}
                      {tier === product.chosenTier && <Badge color="violet">Dipakai</Badge>}
                    </p>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {rupiah(product.prices[tier])}
                    </p>
                    {t && (
                      <p
                        className={cn(
                          'text-xs tabular-nums',
                          t.grossProfit > 0 ? 'text-emerald-700' : 'text-red-700',
                        )}
                      >
                        Untung {rupiah(t.grossProfit)}
                        {t.marginPct !== null && ` · margin ${numberText(t.marginPct)}%`}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-medium text-slate-500">
                  HPP per unit{pc ? ` · ${rupiah(pc.hpp)}` : ''}
                </p>
                <ul className="space-y-0.5 text-sm">
                  {product.costItems.map((cost, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="text-slate-600">
                        {cost.name}
                        {stock && cost.prepaid && (
                          <span className="text-xs text-slate-400"> · di depan</span>
                        )}
                      </span>
                      <span className="tabular-nums">{rupiah(cost.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-slate-500">Harga kompetitor</p>
                {product.competitorPrices.length === 0 ? (
                  <p className="text-sm text-slate-400">—</p>
                ) : (
                  <ul className="space-y-0.5 text-sm">
                    {product.competitorPrices.map((comp, i) => (
                      <li key={i} className="flex justify-between gap-2">
                        <span className="min-w-0 truncate text-slate-600" title={comp.note}>
                          {comp.url ? (
                            <a
                              href={comp.url}
                              target="_blank"
                              rel="noreferrer"
                              className="hover:underline"
                            >
                              {comp.name}
                            </a>
                          ) : (
                            comp.name
                          )}
                        </span>
                        <span className="tabular-nums">{rupiah(comp.price)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <SourceList sources={pricing.sources} />
    </div>
  );
}

// ---- 4. Projection ----------------------------------------------------------------------

export function ProjectionView({
  projection,
  calc,
  version,
}: {
  projection: BdProjectionContent;
  calc: BdCalc;
  version: BdCapitalVersion;
}) {
  const [tableScenario, setTableScenario] = useState<(typeof BD_SCENARIOS)[number]>('normal');
  const results = calc.scenarios;
  const table = results?.find((s) => s.scenario === tableScenario);
  const hasStock = table?.months.some((m) => m.stock > 0) ?? false;
  return (
    <div className="space-y-5">
      {projection.summary && <p className="text-sm text-slate-700">{projection.summary}</p>}
      <p className="text-xs text-slate-500">
        1 unit = 1 {projection.unitLabel}
        {projection.unitNote && ` ${projection.unitNote}`}
      </p>
      <div className="grid gap-3 lg:grid-cols-3">
        {BD_SCENARIOS.map((scenario) => {
          const a = projection.scenarios[scenario];
          const r = results?.find((s) => s.scenario === scenario);
          return (
            <div
              key={scenario}
              className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 text-sm"
            >
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: SCENARIO_COLORS[scenario] }}
                />
                {BD_SCENARIO_LABELS[scenario]}
              </p>
              <p className="text-xs text-slate-600">
                Mulai {numberText(a.startUnits)} {projection.unitLabel}/bulan, naik{' '}
                {numberText(a.growthPct)}% per bulan, maksimal{' '}
                {numberText(version === 'ideal' ? (a.maxUnitsIdeal ?? a.maxUnits) : a.maxUnits)}{' '}
                {projection.unitLabel}/bulan (modal {BD_CAPITAL_VERSION_LABELS[version]}).
              </p>
              {a.reasoning && <p className="text-xs text-slate-500">{a.reasoning}</p>}
              {r && (
                <dl className="mt-auto space-y-1 border-t border-slate-100 pt-2">
                  {[
                    ['Mulai untung bulanan', monthText(r.profitableMonth)],
                    ['Balik modal', monthText(r.paybackMonth)],
                    ['Modal kerja', rupiah(r.workingCapital)],
                    ['Stok', rupiah(r.stockCapital), true],
                    ['Menutup rugi awal', rupiah(r.lossCapital), true],
                    ['Cadangan 1 bulan', rupiah(r.bufferCapital), true],
                    ['Total modal', rupiah(r.totalCapital)],
                    ['Laba bulan terakhir', rupiah(r.endMonthlyProfit)],
                  ].map(([label, value, part]) => (
                    <div
                      key={String(label)}
                      className={cn('flex justify-between gap-2', part && 'pl-3 text-xs')}
                    >
                      <dt className="text-slate-500">{label}</dt>
                      <dd className={cn('tabular-nums', !part && 'font-medium')}>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          );
        })}
      </div>
      {results && <CashChart scenarios={results} />}
      {table && (
        <Section title="Tabel bulanan">
          <div className="flex gap-1">
            {BD_SCENARIOS.map((scenario) => (
              <button
                key={scenario}
                type="button"
                aria-pressed={tableScenario === scenario}
                onClick={() => setTableScenario(scenario)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs',
                  tableScenario === scenario
                    ? 'bg-primary-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                )}
              >
                {BD_SCENARIO_LABELS[scenario]}
              </button>
            ))}
          </div>
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[560px] text-xs tabular-nums">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-right text-slate-500">
                  <th className="py-1.5 text-left font-medium">Bulan</th>
                  <th className="font-medium">Terjual</th>
                  <th className="font-medium">Pendapatan</th>
                  <th className="font-medium">HPP</th>
                  <th className="font-medium">Biaya tetap</th>
                  <th className="font-medium">Laba</th>
                  {hasStock && <th className="font-medium">Uang di stok</th>}
                  <th className="font-medium">Kas kumulatif</th>
                </tr>
              </thead>
              <tbody>
                {table.months.map((m) => (
                  <tr key={m.month} className="border-b border-slate-100 text-right">
                    <td className="py-1 text-left">{m.month}</td>
                    <td>{numberText(m.units)}</td>
                    <td>{rupiah(m.revenue)}</td>
                    <td>{rupiah(m.variableCost)}</td>
                    <td>{rupiah(m.fixedCost)}</td>
                    <td className={m.profit < 0 ? 'text-red-700' : 'text-emerald-700'}>
                      {rupiah(m.profit)}
                    </td>
                    {hasStock && <td>{rupiah(m.stock)}</td>}
                    <td className={m.cash < 0 ? 'text-red-700' : 'text-emerald-700'}>
                      {rupiah(m.cash)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {projection.benchmarks.length > 0 && (
        <Section title="Patokan yang dipakai">
          <Lines items={projection.benchmarks} />
        </Section>
      )}
      <SourceList sources={projection.sources} />
    </div>
  );
}

// ---- 5. Conclusion ----------------------------------------------------------------------

export function CriteriaList({ criteria }: { criteria: NonNullable<BdCalc['criteria']> }) {
  return (
    <ul className="space-y-1.5">
      {criteria.map((c) => (
        <li
          key={c.key}
          className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"
        >
          <span>
            <span className="font-medium text-slate-800">{c.label}</span>
            <span className="block text-xs text-slate-500">Target {c.target}</span>
          </span>
          <span className="text-right">
            <Badge color={c.passed ? 'green' : 'red'}>{c.passed ? 'Lolos' : 'Tidak lolos'}</Badge>
            <span className="mt-0.5 block text-xs text-slate-600 tabular-nums">{c.actual}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ConclusionView({
  conclusion,
  calc,
}: {
  conclusion: BdConclusionContent;
  calc: BdCalc;
}) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-500">Rekomendasi:</span>
        <VerdictBadge verdict={conclusion.verdict} />
      </div>
      <p className="text-sm whitespace-pre-line text-slate-700">{conclusion.summary}</p>
      {calc.criteria && (
        <Section title="Kriteria Proyeksi">
          <CriteriaList criteria={calc.criteria} />
        </Section>
      )}
      <Section title="Alasan utama">
        <Lines items={conclusion.reasons} />
      </Section>
      {conclusion.changes.length > 0 && (
        <Section title="Syaratnya">
          <Lines items={conclusion.changes} />
        </Section>
      )}
      <Section title="Risiko bisnis">
        <ul className="space-y-2">
          {conclusion.risks.map((risk, i) => (
            <li key={i} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <p className="flex items-center gap-2 font-medium text-slate-800">
                {risk.title}
                <Badge
                  color={risk.level === 'high' ? 'red' : risk.level === 'medium' ? 'amber' : 'gray'}
                >
                  {BD_RISK_LEVEL_LABELS[risk.level]}
                </Badge>
              </p>
              {risk.impact && <p className="mt-1 text-slate-600">{risk.impact}</p>}
              {risk.mitigation && (
                <p className="mt-1 text-xs text-slate-500">Cara mengurangi: {risk.mitigation}</p>
              )}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Langkah berikutnya">
        <Lines items={conclusion.nextSteps} />
      </Section>
    </div>
  );
}
