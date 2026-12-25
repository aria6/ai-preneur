import {
  BD_CAREFUL_SOLD_PCT,
  BD_DEFAULT_SETTINGS,
  criteriaOf,
  type BdCriteria,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';

import { cn } from '../../lib/cn';
import type { FieldErrors } from '../../lib/errors';
import * as bdService from '../../services/bd.service';
import { NumberInput, rupiah } from './bd-ui';

const within = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(value)));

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
        Isi
      </label>
      {value !== null && (
        <NumberInput label={label} prefix="Rp" value={value} onChange={onChange} />
      )}
    </div>
  );
}

/**
 * "Batas anda": the four limits. Field errors are looked up as `${errorPrefix}<field>`
 * (e.g. "criteria.maxBreakEvenPct" when sent inside a create request).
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
        title="Modal putaran kembali saat laku"
        description="Paling banyak berapa persen barang harus laku supaya biaya satu putaran kembali. Makin kecil makin aman: 70% berarti masih aman walau 30% tidak laku."
        error={error('maxBreakEvenPct')}
      >
        <NumberInput
          label="Batas modal putaran kembali"
          suffix="%"
          value={value.maxBreakEvenPct}
          onChange={(n) => set({ maxBreakEvenPct: within(n, 1, 100) })}
        />
      </SettingRow>
      <SettingRow
        title="Biaya awal kembali"
        description={`Paling lama berapa bulan biaya awal sekali (alat, sampel, izin) kembali, kalau tiap putaran laku ${BD_CAREFUL_SOLD_PCT}%.`}
        error={error('maxRecoverMonths')}
      >
        <NumberInput
          label="Batas biaya awal kembali"
          suffix="bulan"
          value={value.maxRecoverMonths}
          onChange={(n) => set({ maxRecoverMonths: within(n, 1, 60) })}
        />
      </SettingRow>
      <SettingRow
        title="Uang yang siap hilang"
        description="Uang paling banyak yang siap anda keluarkan untuk putaran pertama, dan ikhlas kalau tidak kembali. Tidak dicentang = tidak dicek."
        error={error('maxCapital')}
      >
        <OptionalAmount
          label="Uang yang siap hilang"
          value={value.maxCapital}
          onChange={(maxCapital) => set({ maxCapital })}
        />
      </SettingRow>
      <SettingRow
        title="Target untung per bulan"
        description="Dipakai menghitung mundur: berapa yang harus laku per bulan untuk mencapainya. Tidak menentukan lolos atau tidak."
        error={error('targetMonthlyProfit')}
      >
        <OptionalAmount
          label="Target untung per bulan"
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
    `Modal putaran kembali saat laku ≤ ${criteria.maxBreakEvenPct}%`,
    `Biaya awal kembali ≤ ${criteria.maxRecoverMonths} bulan`,
    `Uang yang siap hilang: ${criteria.maxCapital !== null ? rupiah(criteria.maxCapital) : 'tidak dicek'}`,
    `Target untung per bulan: ${criteria.targetMonthlyProfit !== null ? rupiah(criteria.targetMonthlyProfit) : 'tidak diisi'}`,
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
      <p className="text-sm font-medium text-slate-700">Batas anda</p>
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
