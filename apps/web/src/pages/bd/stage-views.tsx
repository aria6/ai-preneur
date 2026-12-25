import {
  BD_COST_GROUP_LABELS,
  BD_COST_GROUPS,
  BD_PRICE_SOURCE_LABELS,
  BD_RISK_LEVEL_LABELS,
  type BdCalc,
  type BdConclusionContent,
  type BdCost,
  type BdCriterionCheck,
  type BdMarketContent,
  type BdModelContent,
  type BdPlanContent,
  type BdPriceSource,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Badge } from '../../components/ui/feedback';
import { cn } from '../../lib/cn';
import { Field } from '../pm-hq/pm-ui';
import { Lines, numberText, rupiah, SourceList, VerdictBadge, type Picked } from './bd-ui';

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-2">
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    {children}
  </section>
);

const tone = (value: number) => (value < 0 ? 'text-red-700' : 'text-emerald-700');

/** "Ada sumber" links to the page the number was read from. */
function PriceSource({ source, url }: { source: BdPriceSource; url: string | null }) {
  const label = BD_PRICE_SOURCE_LABELS[source];
  if (source === 'research' && url)
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-xs text-primary-700 hover:underline"
      >
        {label}
      </a>
    );
  return (
    <span className={cn('text-xs', source === 'estimate' ? 'text-amber-700' : 'text-slate-500')}>
      {label}
    </span>
  );
}

// ---- Numbers of the picked combination -------------------------------------------------

/** What one round brings in when all, most or half of it is sold. */
export function OutcomeTable({ picked }: { picked: Picked }) {
  const { option, wayCalc, unit } = picked;
  const hasOnce = wayCalc.once > 0;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm tabular-nums">
        <thead>
          <tr className="border-b border-slate-200 text-right text-xs text-slate-500">
            <th className="py-1.5 text-left font-medium">Kalau dalam satu putaran</th>
            <th className="font-medium">Uang diterima</th>
            {hasOnce && <th className="font-medium">Hasil putaran pertama</th>}
            <th className="font-medium">{hasOnce ? 'Hasil putaran berikutnya' : 'Hasil'}</th>
          </tr>
        </thead>
        <tbody>
          {option.outcomes.map((o) => (
            <tr key={o.soldPct} className="border-b border-slate-100 text-right last:border-0">
              <td className="py-2 text-left text-slate-700">
                {o.soldPct === 100 ? 'Habis semua' : `Laku ${o.soldPct}%`}
                <span className="text-slate-500">
                  {' '}
                  ({numberText(o.soldUnits)} {unit})
                </span>
              </td>
              <td>{rupiah(o.received)}</td>
              {hasOnce && <td className={tone(o.firstProfit)}>{rupiah(o.firstProfit)}</td>}
              <td className={cn('font-medium', tone(o.profit))}>{rupiah(o.profit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CheckList({ checks }: { checks: readonly BdCriterionCheck[] }) {
  return (
    <ul className="space-y-1.5">
      {checks.map((c) => (
        <li
          key={c.key}
          className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"
        >
          <span>
            <span className="font-medium text-slate-800">{c.label}</span>
            <span className="block text-xs text-slate-500">Batas: {c.target}</span>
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

// ---- 1. Conclusion ---------------------------------------------------------------------

export function ConclusionView({ conclusion }: { conclusion: BdConclusionContent }) {
  return (
    <div className="space-y-5">
      {conclusion.tests.length > 0 && (
        <Section title="Tes dulu sebelum keluar modal (urut)">
          <ol className="space-y-2">
            {conclusion.tests.map((test, i) => (
              <li key={i} className="flex gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-semibold text-primary-700">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 font-medium text-slate-900">
                    {test.title}
                    <span className="text-xs font-normal text-slate-500 tabular-nums">
                      {test.cost > 0 ? `Biaya ${rupiah(test.cost)}` : 'Gratis'}
                    </span>
                  </p>
                  {test.how && <p className="text-slate-600">{test.how}</p>}
                  {test.pass && (
                    <p className="mt-1 text-slate-700">
                      <span className="font-medium">Lolos bila:</span> {test.pass}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Section>
      )}
      {conclusion.stopRule && (
        <Section title="Kapan berhenti">
          <p className="text-sm text-slate-700">{conclusion.stopRule}</p>
        </Section>
      )}
      {conclusion.changes.length > 0 && (
        <Section title="Yang perlu diubah">
          <Lines items={conclusion.changes} />
        </Section>
      )}
      <Section title="Alasan utama">
        <Lines items={conclusion.reasons} />
      </Section>
      {conclusion.risks.length > 0 && (
        <Section title="Risiko">
          <ul className="space-y-2">
            {conclusion.risks.map((risk, i) => (
              <li key={i} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <p className="flex items-center gap-2 font-medium text-slate-900">
                  {risk.title}
                  <Badge
                    color={
                      risk.level === 'high' ? 'red' : risk.level === 'medium' ? 'amber' : 'gray'
                    }
                  >
                    {BD_RISK_LEVEL_LABELS[risk.level]}
                  </Badge>
                </p>
                {risk.impact && <p className="mt-1 text-slate-600">{risk.impact}</p>}
                {risk.mitigation && (
                  <p className="mt-1 text-slate-700">
                    <span className="font-medium">Cara mengurangi:</span> {risk.mitigation}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

// ---- 2. Ways to run it -----------------------------------------------------------------

function CostRow({ cost }: { cost: BdCost }) {
  return (
    <tr className="border-b border-slate-100 align-top last:border-0">
      <td className="py-2 pr-3">
        <span className="text-slate-800">{cost.name}</span>
        {cost.note && <span className="block text-xs text-slate-500">{cost.note}</span>}
      </td>
      <td className="py-2 text-right whitespace-nowrap tabular-nums">
        {cost.owned ? (
          <span className="text-slate-500">Tanpa biaya</span>
        ) : (
          <>
            {rupiah(cost.qty * cost.price)}
            <span className="block text-xs text-slate-500">
              {numberText(cost.qty)} {cost.unit} × {rupiah(cost.price)}
            </span>
          </>
        )}
      </td>
      <td className="w-28 py-2 pl-4">
        {!cost.owned && <PriceSource source={cost.source} url={cost.sourceUrl} />}
      </td>
    </tr>
  );
}

export function PlanView({ plan, picked }: { plan: BdPlanContent; picked: Picked }) {
  const { way, wayCalc, unit } = picked;
  return (
    <div className="space-y-5">
      {plan.summary && <p className="text-sm text-slate-700">{plan.summary}</p>}
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
          {way.name}
          {way.fromOwner && <Badge color="violet">Cara anda</Badge>}
        </p>
        {way.description && <p className="text-sm text-slate-600">{way.description}</p>}
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Satu putaran">
          {way.cycleLabel} · {numberText(way.cycleDays)} hari
        </Field>
        <Field label="Hasilnya">
          {numberText(way.output)} {unit}
        </Field>
        <Field label="Biaya tiap putaran">{rupiah(wayCalc.cycle)}</Field>
        <Field label={`Biaya per ${unit}`}>{rupiah(wayCalc.unitCost)}</Field>
      </dl>
      {way.outputNote && <p className="text-xs text-slate-500">Hitungan hasil: {way.outputNote}</p>}
      {wayCalc.toConfirm.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span className="font-medium">Perlu ditanya dulu:</span>{' '}
          {wayCalc.toConfirm.map((c) => `${c.name} (${c.sharePct}% dari uang keluar)`).join(', ')}.
          Harganya masih perkiraan.
        </div>
      )}
      {way.steps.length > 0 && (
        <Section title="Langkahnya">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
            {way.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </Section>
      )}
      {BD_COST_GROUPS.map((group) => {
        const costs = way.costs.filter((cost) => cost.group === group);
        if (costs.length === 0) return null;
        return (
          <Section
            key={group}
            title={
              group === 'optional'
                ? BD_COST_GROUP_LABELS[group]
                : `${BD_COST_GROUP_LABELS[group]} · ${rupiah(wayCalc[group])}`
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <tbody>
                  {costs.map((cost, i) => (
                    <CostRow key={i} cost={cost} />
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        );
      })}
      <SourceList sources={plan.sources} />
    </div>
  );
}

// ---- 3. Market -------------------------------------------------------------------------

/** Every way to run it × every way to sell, so the owner sees what the advice is based on. */
function OptionTable({
  plan,
  market,
  calc,
  picked,
}: {
  plan: BdPlanContent;
  market: BdMarketContent;
  calc: BdCalc;
  picked: Picked;
}) {
  const unit = plan.unitLabel;
  const hasTarget = calc.options.some((o) => o.target);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-sm tabular-nums">
        <thead>
          <tr className="border-b border-slate-200 text-right text-xs text-slate-500">
            <th className="py-1.5 text-left font-medium">Cara jalan + cara jual</th>
            <th className="font-medium">Untung per {unit}</th>
            <th className="font-medium">Harga minimum</th>
            <th className="font-medium">Modal kembali</th>
            {hasTarget && <th className="font-medium">Untuk target anda</th>}
            <th className="pl-4 text-left font-medium">Hasil</th>
          </tr>
        </thead>
        <tbody>
          {calc.options.map((o) => {
            const way = plan.ways.find((w) => w.ref === o.way)!;
            const sale = market.sales.find((s) => s.ref === o.sale)!;
            const current = o === picked.option;
            return (
              <tr
                key={`${o.way}-${o.sale}`}
                className={cn(
                  'border-b border-slate-100 text-right align-top',
                  current && 'bg-primary-50/60',
                )}
              >
                <td className="py-2 pr-3 text-left">
                  <span className="text-slate-800">{way.name}</span>
                  <span className="block text-xs text-slate-500">
                    {sale.name} · {rupiah(sale.price)}
                  </span>
                </td>
                <td className={cn('py-2', tone(o.profitPerUnit))}>{rupiah(o.profitPerUnit)}</td>
                <td className="py-2">{rupiah(o.minPrice)}</td>
                <td className="py-2">
                  {o.breakEvenPct !== null && o.breakEvenPct <= 100
                    ? `laku ${numberText(o.breakEvenPct)}%`
                    : 'tidak kembali'}
                </td>
                {hasTarget && (
                  <td className="py-2">
                    {o.target ? (
                      <>
                        {numberText(o.target.units)} {unit}/bulan
                        <span className="block text-xs text-slate-500">
                          {numberText(o.target.rounds)} putaran
                        </span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                )}
                <td className="py-2 pl-4 text-left">
                  <VerdictBadge verdict={o.verdict} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function MarketView({
  plan,
  market,
  calc,
  picked,
}: {
  plan: BdPlanContent;
  market: BdMarketContent;
  calc: BdCalc;
  picked: Picked;
}) {
  const prices = calc.marketPrices;
  const unit = plan.unitLabel;
  return (
    <div className="space-y-5">
      {market.summary && <p className="text-sm text-slate-700">{market.summary}</p>}
      <Section title="Cara jual">
        <ul className="grid gap-3 lg:grid-cols-2">
          {market.sales.map((sale) => (
            <li
              key={sale.ref}
              className={cn(
                'rounded-lg border px-3 py-2.5 text-sm',
                sale.ref === picked.sale.ref
                  ? 'border-primary-300 bg-primary-50/50'
                  : 'border-slate-200',
              )}
            >
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-medium text-slate-900">{sale.name}</span>
                <span className="font-semibold tabular-nums">{rupiah(sale.price)}</span>
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                {sale.feePct > 0 || sale.feePerUnit > 0
                  ? `Potongan ${[
                      sale.feePct > 0 && `${numberText(sale.feePct)}%`,
                      sale.feePerUnit > 0 && `${rupiah(sale.feePerUnit)} per ${unit}`,
                    ]
                      .filter(Boolean)
                      .join(' + ')}`
                  : 'Tanpa potongan'}{' '}
                · <PriceSource source={sale.source} url={sale.sourceUrl} />
              </p>
              {sale.feeNote && <p className="mt-1 text-xs text-slate-500">{sale.feeNote}</p>}
              {sale.note && <p className="mt-1 text-slate-600">{sale.note}</p>}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Semua pilihan dibandingkan">
        <OptionTable plan={plan} market={market} calc={calc} picked={picked} />
        <p className="text-xs text-slate-500">
          Harga minimum = harga terendah yang tidak rugi kalau satu putaran habis terjual. Modal
          kembali dihitung dari biaya tiap putaran.
        </p>
      </Section>
      <Section title="Harga pesaing">
        {prices ? (
          <p className="text-sm text-slate-600 tabular-nums">
            {rupiah(prices.min)} – {rupiah(prices.max)}, tengahnya {rupiah(prices.median)}.
          </p>
        ) : (
          <p className="text-sm text-slate-500">
            Belum ada harga pesaing. Tambahkan lewat “Ubah angka” supaya harga jual bisa dinilai.
          </p>
        )}
        <ul className="divide-y divide-slate-100 text-sm">
          {market.competitors.map((c, i) => (
            <li key={i} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0">
                {c.url ? (
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-800 hover:underline"
                  >
                    {c.name}
                  </a>
                ) : (
                  <span className="text-slate-800">{c.name}</span>
                )}
                {(c.sold || c.note) && (
                  <span className="block text-xs text-slate-500">
                    {[c.sold, c.note].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
              <span className="whitespace-nowrap tabular-nums">{rupiah(c.price)}</span>
            </li>
          ))}
        </ul>
      </Section>
      <SourceList sources={market.sources} />
    </div>
  );
}

// ---- 4. Model ---------------------------------------------------------------------------

export function ModelView({
  model,
  picked,
  actions,
}: {
  model: BdModelContent;
  picked: Picked;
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
      {view === 'list' ? (
        <ModelList model={model} />
      ) : (
        <ModelCanvas model={model} picked={picked} />
      )}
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
function ModelCanvas({ model, picked }: { model: BdModelContent; picked: Picked }) {
  const { way, wayCalc, sale, option, unit } = picked;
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
          <ul className="space-y-0.5 text-slate-700 tabular-nums">
            <li>
              {way.cycleLabel}: {rupiah(wayCalc.cycle)}
            </li>
            <li>Biaya awal sekali: {rupiah(wayCalc.once)}</li>
            <li>
              Biaya per {unit}: {rupiah(wayCalc.unitCost)}
            </li>
          </ul>
        </CanvasBox>
        <CanvasBox title="Revenue Streams" className="col-span-3">
          <Lines items={model.revenueStreams} />
          <p className="mt-1 text-slate-600 tabular-nums">
            {sale.name}: {rupiah(sale.price)} per {unit} · untung {rupiah(option.profitPerUnit)}
          </p>
        </CanvasBox>
      </div>
    </div>
  );
}
