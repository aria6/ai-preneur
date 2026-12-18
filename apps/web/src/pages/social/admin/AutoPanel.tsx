import {
  ADMIN_AUTO_LABELS,
  updateAdminAutoRequestSchema,
  type AdminAutoLabel,
  type AdminAutoResponse,
  type AdminAutoSettings,
  type AdminLabel,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Alert, Card } from '../../../components/ui/feedback';
import { SelectField, TextField, Toggle } from '../../../components/ui/fields';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import * as adminService from '../../../services/social-admin.service';

const LABEL_TEXT: Record<AdminLabel, string> = {
  praise: 'Pujian',
  question: 'Pertanyaan',
  other: 'Lainnya',
  lead: 'Minat beli',
  complaint: 'Keluhan',
  spam: 'Spam',
};

const HOURS = Array.from({ length: 25 }, (_, hour) => hour);
const hourText = (hour: number) => `${String(hour).padStart(2, '0')}.00`;

function LabelChecks({
  title,
  hint,
  value,
  disabled,
  onChange,
}: {
  title: string;
  hint?: string;
  value: AdminAutoLabel[];
  disabled: boolean;
  onChange: (labels: AdminAutoLabel[]) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-800">{title}</legend>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {ADMIN_AUTO_LABELS.map((label) => (
          <label key={label} className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={value.includes(label)}
              disabled={disabled}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, label]
                    : value.filter((candidate) => candidate !== label),
                )
              }
            />
            {LABEL_TEXT[label]}
          </label>
        ))}
        {(['lead', 'complaint'] as const).map((label) => (
          <label key={label} className="flex items-center gap-2 text-sm text-slate-400">
            <input type="checkbox" checked={false} disabled />
            {LABEL_TEXT[label]} (selalu direview)
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Mode Otomatis of one account: which confident drafts go out without review. */
export function AutoPanel({ accountId, canManage }: { accountId: string; canManage: boolean }) {
  const [data, setData] = useState<AdminAutoResponse | null>(null);
  const [form, setForm] = useState<AdminAutoSettings | null>(null);
  const [limitText, setLimitText] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminService
      .getAdminAuto(accountId, controller.signal)
      .then((result) => {
        setData(result);
        setForm(result.settings);
        setLimitText(String(result.settings.dailyLimit));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setStatus({ type: 'error', message: errorMessage(error) });
      });
    return () => controller.abort();
  }, [accountId]);

  if (!data || !form) {
    return status ? (
      <Alert>{status.message}</Alert>
    ) : (
      <div className="flex justify-center py-12 text-slate-400">
        <Spinner className="size-6" />
      </div>
    );
  }

  const set = (patch: Partial<AdminAutoSettings>) => setForm({ ...form, ...patch });
  const disabled = !canManage || saving;

  const save = async () => {
    setStatus(null);
    const parsed = updateAdminAutoRequestSchema.safeParse({
      ...form,
      dailyLimit: Number(limitText),
    });
    if (!parsed.success) {
      setStatus({
        type: 'error',
        message: parsed.error.issues[0]?.message ?? 'Isian tidak valid.',
      });
      return;
    }
    setSaving(true);
    try {
      const result = await adminService.updateAdminAuto(accountId, parsed.data);
      setData(result);
      setForm(result.settings);
      setLimitText(String(result.settings.dailyLimit));
      setStatus({ type: 'success', message: 'Mode Otomatis disimpan.' });
    } catch (error) {
      setStatus({ type: 'error', message: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-4">
      <Card>
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold">Mode Otomatis</h2>
          <p className="text-sm text-slate-500">
            Draf yang AI yakini dan kategorinya diizinkan langsung dijadwalkan tanpa review, tetap
            dengan jeda acak. Sebelum terkirim masih bisa dibatalkan dari tab Terjadwal.
          </p>
        </div>
        <div className="space-y-5 px-5 py-4">
          {status && <Alert variant={status.type}>{status.message}</Alert>}
          {!data.notesReady && (
            <Alert variant="warning">
              Catatan Akun masih kosong atau masih draf AI. Selama belum Anda simpan, semua balasan
              tetap masuk kotak masuk untuk direview.
            </Alert>
          )}
          <Toggle
            checked={form.enabled}
            onChange={(enabled) => set({ enabled })}
            disabled={disabled}
            label={form.enabled ? 'Mode Otomatis aktif' : 'Mode Otomatis nonaktif'}
            description={`Hari ini ${data.todayCount} dari ${form.dailyLimit} balasan otomatis terpakai.`}
          />
          <LabelChecks
            title="Komentar yang boleh dibalas otomatis"
            value={form.commentLabels}
            disabled={disabled}
            onChange={(commentLabels) => set({ commentLabels })}
          />
          <LabelChecks
            title="DM yang boleh dibalas otomatis"
            hint="Balasan DM otomatis hanya dijadwalkan bila masih sempat terkirim dalam batas 24 jam."
            value={form.dmLabels}
            disabled={disabled}
            onChange={(dmLabels) => set({ dmLabels })}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Batas per hari"
              type="number"
              min={1}
              max={500}
              inputMode="numeric"
              value={limitText}
              onChange={(event) => setLimitText(event.target.value)}
              hint="Sisanya masuk kotak masuk."
              disabled={disabled}
            />
            <SelectField
              label="Jam aktif mulai (WIB)"
              value={form.activeStartHour}
              onChange={(event) => set({ activeStartHour: Number(event.target.value) })}
              disabled={disabled}
            >
              {HOURS.slice(0, 24).map((hour) => (
                <option key={hour} value={hour}>
                  {hourText(hour)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Sampai (WIB)"
              value={form.activeEndHour}
              onChange={(event) => set({ activeEndHour: Number(event.target.value) })}
              disabled={disabled}
              hint="Di luar jam ini balasan ditahan sampai jam mulai."
            >
              {HOURS.slice(1).map((hour) => (
                <option key={hour} value={hour}>
                  {hourText(hour)}
                </option>
              ))}
            </SelectField>
          </div>
          <p className="text-xs text-slate-500">
            Selalu direview, apa pun setelannya: minat beli, keluhan, &ldquo;Perlu jawaban
            Anda&rdquo;, draf yang AI ragukan, dan pesan yang Anda minta draf ulang.
          </p>
        </div>
        {canManage && (
          <div className="flex justify-end border-t border-slate-100 px-5 py-3">
            <Button onClick={() => void save()} loading={saving}>
              Simpan
            </Button>
          </div>
        )}
      </Card>

      <Card>
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold">Seberapa sering draf AI disetujui apa adanya</h2>
          <p className="text-sm text-slate-500">
            Dari draf yang Anda setujui sendiri. Kategori dengan persentase tinggi aman dicoba
            otomatis.
          </p>
        </div>
        {data.stats.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-500">Belum ada draf yang Anda setujui.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="px-5 py-2 font-medium">Jenis</th>
                <th className="px-5 py-2 font-medium">Kategori</th>
                <th className="px-5 py-2 text-right font-medium">Tanpa diubah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.stats.map((stat) => (
                <tr key={`${stat.kind}:${stat.label}`}>
                  <td className="px-5 py-2">{stat.kind === 'dm' ? 'DM' : 'Komentar'}</td>
                  <td className="px-5 py-2">{LABEL_TEXT[stat.label]}</td>
                  <td className="px-5 py-2 text-right tabular-nums">
                    {stat.unchanged} dari {stat.approved} (
                    {Math.round((stat.unchanged / stat.approved) * 100)}%)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
