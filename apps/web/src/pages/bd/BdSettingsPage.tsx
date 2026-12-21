import {
  BD_DRAFT_TIMEOUT_MAX,
  BD_DRAFT_TIMEOUT_MIN,
  BD_PROJECTION_MONTHS,
  PERMISSIONS,
  type BdSettings,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert, Card, PageHeader } from '../../components/ui/feedback';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { apiFieldErrors, errorMessage, type FieldErrors } from '../../lib/errors';
import * as bdService from '../../services/bd.service';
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

/** Pengaturan BD Manager: Kriteria Proyeksi + how the Cek Proyeksi AI runs. */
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
        title="Pengaturan BD Manager"
        description="Patokan untuk menilai apakah proyeksi bisnis cukup bagus untuk anda jalankan, dan cara AI mengerjakan Cek Proyeksi."
      />
      {error && <Alert className="mb-4">{error}</Alert>}
      {saved && (
        <Alert variant="success" className="mb-4">
          Tersimpan. Kesimpulan berikutnya memakai kriteria ini; pengaturan pekerja langsung
          berlaku.
        </Alert>
      )}
      {!settings ? (
        !error && (
          <div className="flex justify-center py-16 text-slate-400">
            <Spinner className="size-7" />
          </div>
        )
      ) : (
        <div className="max-w-3xl space-y-5">
          <Card className="px-5 py-1">
            <h2 className="pt-4 font-semibold text-slate-900">Kriteria Proyeksi</h2>
            <p className="text-xs text-slate-500">Kriteria yang tidak dicentang tidak dicek.</p>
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
          </Card>
          <Card className="px-5 py-1">
            <h2 className="pt-4 font-semibold text-slate-900">Pekerja AI</h2>
            <Row
              title="Jeda Cek Proyeksi"
              description="Selama dijeda, Cek Proyeksi baru tetap bisa dibuat tapi menunggu di antrean. Berguna saat kuota Claude sedang tipis. Yang sedang berjalan tetap diselesaikan."
            >
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.paused}
                  onChange={(event) => update({ paused: event.target.checked })}
                />
                {settings.paused ? 'Dijeda' : 'Berjalan'}
              </label>
            </Row>
            <Row
              title="Batas waktu draf"
              description={`Lama maksimal AI menyusun draf (termasuk riset web). Lewat dari ini, Cek Proyeksi ditandai gagal dan bisa dicoba lagi. ${BD_DRAFT_TIMEOUT_MIN}–${BD_DRAFT_TIMEOUT_MAX} menit.`}
              error={fieldErrors.draftTimeoutMinutes}
            >
              <NumberInput
                label="Batas waktu draf"
                suffix="menit"
                value={settings.draftTimeoutMinutes}
                onChange={(n) =>
                  update({
                    draftTimeoutMinutes: Math.max(
                      BD_DRAFT_TIMEOUT_MIN,
                      Math.min(BD_DRAFT_TIMEOUT_MAX, Math.round(n)),
                    ),
                  })
                }
              />
            </Row>
          </Card>
          {canManage && (
            <div className="flex justify-end">
              <Button loading={saving} onClick={() => void save()}>
                Simpan
              </Button>
            </div>
          )}
        </div>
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
