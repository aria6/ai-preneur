import {
  BD_CASE_STATUS_LABELS,
  BD_VERDICT_LABELS,
  type BdCaseStatus,
  type BdCalc,
  type BdMarketContent,
  type BdOption,
  type BdPlanContent,
  type BdSale,
  type BdVerdict,
  type BdWay,
  type BdWayCalc,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Badge } from '../../components/ui/feedback';
import { cn } from '../../lib/cn';

const rupiahFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const compactFormat = new Intl.NumberFormat('id-ID', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const rupiah = (value: number) => `Rp ${rupiahFormat.format(Math.round(value))}`;
export const rupiahShort = (value: number) =>
  `${value < 0 ? '−' : ''}Rp ${compactFormat.format(Math.abs(value))}`;
export const numberText = (value: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value);

/** One way to run it + one way to sell, with its numbers: what the page shows. */
export interface Picked {
  way: BdWay;
  wayCalc: BdWayCalc;
  sale: BdSale;
  option: BdOption;
  /** Short unit of one sale. */
  unit: string;
}

/** The asked combination, or the advised one when it no longer exists. */
export function pick(
  plan: BdPlanContent,
  market: BdMarketContent,
  calc: BdCalc,
  asked: { way?: string; sale?: string },
): Picked {
  const way =
    plan.ways.find((w) => w.ref === asked.way) ??
    plan.ways.find((w) => w.ref === calc.recommended.way)!;
  const sale =
    market.sales.find((s) => s.ref === asked.sale) ??
    market.sales.find((s) => s.ref === calc.recommended.sale)!;
  return {
    way,
    sale,
    wayCalc: calc.ways.find((w) => w.ref === way.ref)!,
    option: calc.options.find((o) => o.way === way.ref && o.sale === sale.ref)!,
    unit: plan.unitLabel,
  };
}

export function CaseStatusBadge({ status }: { status: BdCaseStatus }) {
  const color =
    status === 'review'
      ? 'amber'
      : status === 'completed'
        ? 'green'
        : status === 'failed'
          ? 'red'
          : 'violet';
  return <Badge color={color}>{BD_CASE_STATUS_LABELS[status]}</Badge>;
}

export function VerdictBadge({ verdict }: { verdict: BdVerdict }) {
  const color = verdict === 'go' ? 'green' : verdict === 'pivot' ? 'amber' : 'red';
  return <Badge color={color}>{BD_VERDICT_LABELS[verdict]}</Badge>;
}

const formatInput = (n: number, decimals: boolean) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: decimals ? 2 : 0 }).format(n);

/**
 * Number box for Rupiah / quantities: shows thousands separators, accepts "1.500.000"
 * or "1500000". Calls onChange with the number (0 when empty).
 */
export function NumberInput({
  value,
  onChange,
  label,
  prefix,
  suffix,
  decimals = false,
  allowNegative = false,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  prefix?: string;
  suffix?: string;
  decimals?: boolean;
  allowNegative?: boolean;
  className?: string;
}) {
  // While typing the raw text is kept; otherwise the formatted value is shown.
  const [text, setText] = useState<string | null>(null);
  return (
    <span
      className={cn(
        // Same box as TextField (border, padding, shadow) so they line up side by side.
        'flex items-center rounded-lg border border-slate-300 bg-white text-sm shadow-xs focus-within:border-primary-500 focus-within:outline-2 focus-within:outline-primary-100',
        className,
      )}
    >
      {prefix && <span className="pl-3 text-xs whitespace-nowrap text-slate-400">{prefix}</span>}
      <input
        aria-label={label}
        inputMode={decimals ? 'decimal' : 'numeric'}
        value={text ?? formatInput(value, decimals)}
        onFocus={() => setText(formatInput(value, decimals))}
        onBlur={() => setText(null)}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          const negative = allowNegative && raw.trim().startsWith('-');
          const cleaned = decimals
            ? raw
                .replace(/\./g, '')
                .replace(',', '.')
                .replace(/[^\d.]/g, '')
            : raw.replace(/[^\d]/g, '');
          const n = Number(cleaned || 0);
          if (Number.isFinite(n)) onChange(negative ? -n : n);
        }}
        className="w-full min-w-0 bg-transparent px-3 py-2 text-right text-slate-900 tabular-nums focus:outline-none"
      />
      {suffix && <span className="pr-3 text-xs whitespace-nowrap text-slate-400">{suffix}</span>}
    </span>
  );
}

/** A labelled stat: small caption over a bold value. */
export function Stat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'good' | 'bad';
}) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5">
      <p className="text-xs text-slate-500">{label}</p>
      <p
        className={cn(
          'mt-0.5 text-base font-semibold tabular-nums',
          tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-red-700' : 'text-slate-900',
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** Bulleted list, or a dash when empty. */
export function Lines({ items }: { items: readonly string[] }) {
  if (items.length === 0) return <p className="text-sm text-slate-400">—</p>;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

export function SourceList({ sources }: { sources: readonly { title: string; url: string }[] }) {
  if (sources.length === 0) return null;
  return (
    <div className="border-t border-slate-100 pt-3">
      <p className="mb-1 text-xs font-medium text-slate-500">Sumber</p>
      <ul className="space-y-0.5 text-xs">
        {sources.map((source) => (
          <li key={source.url}>
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="text-primary-700 hover:underline"
            >
              {source.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
