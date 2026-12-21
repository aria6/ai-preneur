import {
  BD_DEFAULT_SETTINGS,
  BD_PROJECTION_MONTHS,
  criteriaOf,
  type BdCriteria,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';

import { cn } from '../../lib/cn';
import type { FieldErrors } from '../../lib/errors';
import * as bdService from '../../services/bd.service';
import { NumberInput, rupiah } from './bd-ui';

const months = (value: number) => Math.max(1, Math.min(BD_PROJECTION_MONTHS, Math.round(value)));

/** A setting: title + explanation on the left, control on the right. */
export function SettingRow({
  title,
  description,
  error,
  children,
}: {
  title: string;
  description: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 py-4 last:border-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-xs text-slate-500">{description}</p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
      {/* Fixed width so large amounts (Rp ratusan juta) stay readable. */}
      <div className="w-full shrink-0 sm:w-64">{children}</div>
    </div>
  );
}

/** Rupiah amount that may be left empty (= not checked). */
function OptionalAmount({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="inline-flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={value !== null}
          onChange={(event) => onChange(event.target.checked ? 0 : null)}
        />
        Dicek
      </label>
      {value !== null && (
        <NumberInput label={label} prefix="Rp" value={value} onChange={onChange} />
      )}
    </div>
  );
}

/**
 * The four Kriteria Proyeksi. Field errors are looked up as `${errorPrefix}<field>`
 * (e.g. "criteria.paybackNormalMaxMonths" when sent inside a create request).
 */
export function CriteriaFields({
  value,
  onChange,
  errors = {},
  errorPrefix = '',
}: {
  value: BdCriteria;
  onChange: (next: BdCriteria) => void;
  errors?: FieldErrors;
  errorPrefix?: string;
}) {
  const set = (patch: Partial<BdCriteria>) => onChange({ ...value, ...patch });
  const error = (field: keyof BdCriteria) => errors[`${errorPrefix}${field}`];
  return (
    <div>
      <SettingRow
        title="Balik modal — skenario normal"
        description="Paling lama berapa bulan sampai uang yang dikeluarkan kembali, kalau penjualan berjalan seperti perkiraan."
        error={error('paybackNormalMaxMonths')}
      >
        <NumberInput
          label="Batas balik modal skenario normal"
          suffix="bulan"
          value={value.paybackNormalMaxMonths}
          onChange={(n) => set({ paybackNormalMaxMonths: months(n) })}
        />
      </SettingRow>
      <SettingRow
        title="Balik modal — skenario pesimis"
        description="Batas kalau penjualan lebih lambat dari perkiraan."
        error={error('paybackPessimisticMaxMonths')}
      >
        <NumberInput
          label="Batas balik modal skenario pesimis"
          suffix="bulan"
          value={value.paybackPessimisticMaxMonths}
          onChange={(n) => set({ paybackPessimisticMaxMonths: months(n) })}
        />
      </SettingRow>
      <SettingRow
        title="Modal maksimal"
        description="Uang paling banyak yang siap dikeluarkan (modal awal + modal kerja sampai untung). Tidak dicentang = tidak dicek."
        error={error('maxCapital')}
      >
        <OptionalAmount
          label="Modal maksimal"
          value={value.maxCapital}
          onChange={(maxCapital) => set({ maxCapital })}
        />
      </SettingRow>
      <SettingRow
        title="Target laba bulanan"
        description={`Laba per bulan yang diharapkan setelah bisnis berjalan (dicek di bulan ke-${BD_PROJECTION_MONTHS}, skenario normal). Tidak dicentang = tidak dicek.`}
        error={error('targetMonthlyProfit')}
      >
        <OptionalAmount
          label="Target laba bulanan"
          value={value.targetMonthlyProfit}
          onChange={(targetMonthlyProfit) => set({ targetMonthlyProfit })}
        />
      </SettingRow>
    </div>
  );
}

/** One line per criterion, for showing the defaults. */
export function criteriaSummary(criteria: BdCriteria): string[] {
  return [
    `Balik modal normal ≤ ${criteria.paybackNormalMaxMonths} bulan`,
    `Balik modal pesimis ≤ ${criteria.paybackPessimisticMaxMonths} bulan`,
    `Modal maksimal: ${criteria.maxCapital !== null ? rupiah(criteria.maxCapital) : 'tidak dicek'}`,
    `Target laba bulanan: ${criteria.targetMonthlyProfit !== null ? rupiah(criteria.targetMonthlyProfit) : 'tidak dicek'}`,
  ];
}

/**
 * New Cek Proyeksi: use the default criteria from Pengaturan, or set this case's own.
 * `value` null = default.
 */
export function CriteriaChoice({
  defaults,
  value,
  onChange,
  errors,
}: {
  defaults: BdCriteria;
  value: BdCriteria | null;
  onChange: (next: BdCriteria | null) => void;
  errors?: FieldErrors;
}) {
  const option = (custom: boolean, title: string) => (
    <label
      className={cn(
        'flex flex-1 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
        (value !== null) === custom
          ? 'border-primary-400 bg-primary-50/50 font-medium text-slate-900'
          : 'border-slate-200 text-slate-600 hover:bg-slate-50',
      )}
    >
      <input
        type="radio"
        name="bd-criteria-choice"
        checked={(value !== null) === custom}
        onChange={() => onChange(custom ? { ...defaults } : null)}
      />
      {title}
    </label>
  );
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">Kriteria Proyeksi</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        {option(false, 'Pakai default')}
        {option(true, 'Atur sendiri')}
      </div>
      {value === null ? (
        <ul className="space-y-0.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {criteriaSummary(defaults).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : (
        <div className="rounded-lg border border-slate-200 px-3">
          <CriteriaFields
            value={value}
            onChange={onChange}
            errors={errors ?? {}}
            errorPrefix="criteria."
          />
        </div>
      )}
    </div>
  );
}

/** Default criteria from Pengaturan, loaded when `enabled` (e.g. a dialog opens). */
export function useDefaultCriteria(enabled: boolean): BdCriteria | null {
  const [defaults, setDefaults] = useState<BdCriteria | null>(null);
  useEffect(() => {
    if (!enabled || defaults) return;
    const controller = new AbortController();
    bdService
      .getSettings(controller.signal)
      .then((settings) => setDefaults(criteriaOf(settings)))
      .catch(() => {
        // Settings unreadable: the server applies the defaults anyway.
        if (!controller.signal.aborted) setDefaults(criteriaOf(BD_DEFAULT_SETTINGS));
      });
    return () => controller.abort();
  }, [enabled, defaults]);
  return defaults;
}
