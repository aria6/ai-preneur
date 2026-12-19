import { BD_PROJECTION_MONTHS, PERMISSIONS, type BdSettings } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert, Card, PageHeader } from '../../components/ui/feedback';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { apiFieldErrors, errorMessage, type FieldErrors } from '../../lib/errors';
import * as bdService from '../../services/pm-bd.service';
import { NumberInput } from './bd-ui';

const months = (value: number) => Math.max(1, Math.min(BD_PROJECTION_MONTHS, Math.round(value)));

function Row({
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
      <div className="max-w-md">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-xs text-slate-500">{description}</p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
      <div className="w-full sm:w-64">{children}</div>
    </div>
  );
}

/** Kriteria Proyeksi: what a Business Case's projection is checked against. */
export function BdSettingsPage() {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.BD_MANAGER_MANAGE);
  const [settings, setSettings] = useState<BdSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    bdService
      .getSettings(controller.signal)
      .then(setSettings)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, []);

  const update = (patch: Partial<BdSettings>) => {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...patch } : current));
  };

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      setSettings(await bdService.saveSettings(settings));
      setSaved(true);
    } catch (reason) {
      setFieldErrors(apiFieldErrors(reason));
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Kriteria Proyeksi"
        description="Patokan yang dipakai BD Manager AIgent untuk menilai apakah proyeksi sebuah bisnis cukup bagus untuk anda jalankan. Kriteria yang dikosongkan tidak dicek."
      />
      {error && <Alert className="mb-4">{error}</Alert>}
      {saved && (
        <Alert variant="success" className="mb-4">
          Tersimpan. Business case berikutnya dan kesimpulan yang diperbarui memakai kriteria ini.
        </Alert>
      )}
      {!settings ? (
        !error && (
          <div className="flex justify-center py-16 text-slate-400">
            <Spinner className="size-7" />
          </div>
        )
      ) : (
        <Card className="max-w-3xl px-5 py-1">
          <Row
            title="Balik modal — skenario normal"
            description="Paling lama berapa bulan sampai uang yang anda keluarkan kembali, kalau penjualan berjalan seperti perkiraan."
            error={fieldErrors.paybackNormalMaxMonths}
          >
            <NumberInput
              label="Batas balik modal skenario normal"
              suffix="bulan"
              value={settings.paybackNormalMaxMonths}
              onChange={(n) => update({ paybackNormalMaxMonths: months(n) })}
            />
          </Row>
          <Row
            title="Balik modal — skenario pesimis"
            description="Batas kalau penjualan lebih lambat dari perkiraan."
            error={fieldErrors.paybackPessimisticMaxMonths}
          >
            <NumberInput
              label="Batas balik modal skenario pesimis"
              suffix="bulan"
              value={settings.paybackPessimisticMaxMonths}
              onChange={(n) => update({ paybackPessimisticMaxMonths: months(n) })}
            />
          </Row>
          <Row
            title="Modal maksimal"
            description="Uang paling banyak yang siap anda keluarkan (modal awal + modal kerja sampai untung). Kosongkan bila tidak dicek."
            error={fieldErrors.maxCapital}
          >
            <OptionalAmount
              label="Modal maksimal"
              value={settings.maxCapital}
              onChange={(value) => update({ maxCapital: value })}
            />
          </Row>
          <Row
            title="Target laba bulanan"
            description={`Laba per bulan yang anda harapkan setelah bisnis berjalan (dicek di bulan ke-${BD_PROJECTION_MONTHS}, skenario normal). Kosongkan bila tidak dicek.`}
            error={fieldErrors.targetMonthlyProfit}
          >
            <OptionalAmount
              label="Target laba bulanan"
              value={settings.targetMonthlyProfit}
              onChange={(value) => update({ targetMonthlyProfit: value })}
            />
          </Row>
          {canManage && (
            <div className="flex justify-end py-4">
              <Button loading={saving} onClick={() => void save()}>
                Simpan
              </Button>
            </div>
          )}
        </Card>
      )}
    </>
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
