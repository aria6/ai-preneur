import {
  BD_CASE_STATUS_LABELS,
  BD_PROJECTION_MONTHS,
  BD_STAGE_LABELS,
  BD_STAGES,
  BD_VERDICT_LABELS,
  type BdCaseStatus,
  type BdScenario,
  type BdStage,
  type BdVerdict,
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
export const monthText = (month: number | null) =>
  month === null ? `> ${BD_PROJECTION_MONTHS} bulan` : `Bulan ke-${month}`;

/** Fixed series order (identity follows the scenario): normal, pessimistic, optimistic. */
export const SCENARIO_COLORS: Record<BdScenario, string> = {
  normal: '#257de0',
  pessimistic: '#f47230',
  optimistic: '#00b894',
};

export function CaseStatusBadge({ status }: { status: BdCaseStatus | null }) {
  if (!status) return <Badge color="amber">Menunggu tugas syarat</Badge>;
  const color =
    status === 'review'
      ? 'amber'
      : status === 'completed'
        ? 'green'
        : status === 'drafting'
          ? 'violet'
          : 'gray';
  return <Badge color={color}>{BD_CASE_STATUS_LABELS[status]}</Badge>;
}

export function VerdictBadge({ verdict }: { verdict: BdVerdict }) {
  const color = verdict === 'go' ? 'green' : verdict === 'pivot' ? 'amber' : 'red';
  return <Badge color={color}>{BD_VERDICT_LABELS[verdict]}</Badge>;
}

/** Index of the current stage in BD_STAGES; BD_STAGES.length once completed. */
export function stageIndex(status: BdCaseStatus | null, stage: BdStage): number {
  if (status === 'completed') return BD_STAGES.length;
  return status === null ? 0 : BD_STAGES.indexOf(stage);
}

export function stageCaption(status: BdCaseStatus | null, stage: BdStage): string {
  if (status === 'cancelled') return 'Business case dibatalkan';
  if (status === 'completed') return 'Selesai · laporan terkirim ke HQ';
  if (status === null) return `Tahap 1 dari ${BD_STAGES.length} · Belum dimulai`;
  return `Tahap ${BD_STAGES.indexOf(stage) + 1} dari ${BD_STAGES.length} · ${BD_STAGE_LABELS[stage]}`;
}

/** Five dots joined by a line + one caption. */
export function StageStepper({ status, stage }: { status: BdCaseStatus | null; stage: BdStage }) {
  const cancelled = status === 'cancelled';
  const current = stageIndex(status, stage);
  const tone =
    status === 'completed'
      ? 'text-emerald-800'
      : status === 'review'
        ? 'text-amber-800'
        : status === 'drafting'
          ? 'text-violet-800'
          : 'text-slate-500';
  return (
    <div aria-label={stageCaption(status, stage)}>
      <ol className="flex items-center">
        {BD_STAGES.map((name, index) => {
          const done = !cancelled && index < current;
          const isCurrent = !cancelled && index === current;
          return (
            <li
              key={name}
              title={BD_STAGE_LABELS[name]}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn('flex items-center', index > 0 && 'flex-1')}
            >
              {index > 0 && (
                <span
                  className={cn(
                    'h-0.5 flex-1',
                    done || isCurrent ? 'bg-emerald-400' : 'bg-slate-200',
                  )}
                />
              )}
              <span
                className={cn(
                  'shrink-0 rounded-full',
                  done && 'size-2.5 bg-emerald-500',
                  isCurrent && `size-3.5 border-[3px] border-current bg-white ${tone}`,
                  !done && !isCurrent && 'size-2.5 bg-slate-200',
                )}
              />
              <span className="sr-only">{BD_STAGE_LABELS[name]}</span>
            </li>
          );
        })}
      </ol>
      <p className={cn('mt-1.5 truncate text-xs font-medium', tone)}>
        {stageCaption(status, stage)}
      </p>
    </div>
  );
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
        'flex h-9 items-center rounded-lg border border-slate-300 bg-white text-sm focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20',
        className,
      )}
    >
      {prefix && <span className="pl-2.5 text-xs text-slate-400">{prefix}</span>}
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
        className="h-full w-full min-w-0 bg-transparent px-2.5 text-right tabular-nums focus:outline-none"
      />
      {suffix && <span className="pr-2.5 text-xs text-slate-400">{suffix}</span>}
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
