import {
  BD_DRAFT_TIMEOUT_MAX,
  BD_DRAFT_TIMEOUT_MIN,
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
import { CriteriaFields, SettingRow } from './criteria-fields';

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
          Tersimpan. Cek Proyeksi baru memakai kriteria default ini; pengaturan pekerja langsung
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
            <h2 className="pt-4 font-semibold text-slate-900">Kriteria Proyeksi default</h2>
            <p className="text-xs text-slate-500">
              Dipakai saat Cek Proyeksi baru dibuat dengan pilihan “Pakai default”. Cek Proyeksi
              yang sudah ada punya kriterianya sendiri dan tidak ikut berubah.
            </p>
            <CriteriaFields
              value={settings}
              onChange={(next) => update(next)}
              errors={fieldErrors}
            />
          </Card>
          <Card className="px-5 py-1">
            <h2 className="pt-4 font-semibold text-slate-900">Pekerja AI</h2>
            <SettingRow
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
            </SettingRow>
            <SettingRow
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
            </SettingRow>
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
