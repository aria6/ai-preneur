import {
  MEDIA_RETENTION_OPTIONS,
  mediaRetentionLabel,
  SM_CAMPAIGN_STATUS_LABELS,
  type MediaCampaignUsageDto,
  type MediaRetentionDays,
  type MediaStorageOverviewDto,
  type SmCampaignStatus,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, Card, EmptyState, PageHeader } from '../../components/ui/feedback';
import { SelectField } from '../../components/ui/fields';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { errorMessage } from '../../lib/errors';
import * as storageService from '../../services/media-storage.service';

function size(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

const retentionValue = (days: MediaRetentionDays) => (days === null ? 'never' : String(days));
const parseRetention = (value: string): MediaRetentionDays =>
  value === 'never' ? null : (Number(value) as 0 | 7 | 30);

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}

function campaignName(item: MediaCampaignUsageDto): string {
  if (!item.projectTitle) return 'Berkas tanpa campaign';
  return item.accountUsername
    ? `${item.projectTitle} · @${item.accountUsername}`
    : item.projectTitle;
}

export function StoragePage() {
  const [data, setData] = useState<MediaStorageOverviewDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<MediaCampaignUsageDto | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    storageService
      .getStorage(controller.signal)
      .then(setData)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  const run = async (key: string, action: () => Promise<MediaStorageOverviewDto>) => {
    setActionError(null);
    setBusy(key);
    try {
      setData(await action());
      return true;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <PageHeader
      title="Penyimpanan Aset"
      description="Video campaign yang dibuat Social Media Manager AIgent: berapa banyak ruang disk yang dipakai dan berapa lama video disimpan setelah tayang."
    />
  );
  if (loadError && !data)
    return (
      <>
        {header}
        <Alert>{loadError}</Alert>
      </>
    );
  if (!data)
    return (
      <>
        {header}
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      </>
    );

  const { disk } = data;
  const usedPercent = disk
    ? Math.round(((disk.totalBytes - disk.freeBytes) / disk.totalBytes) * 100)
    : null;

  return (
    <>
      {header}
      {actionError && <Alert className="mb-4">{actionError}</Alert>}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat
          label="Video campaign"
          value={size(data.total.bytes)}
          hint={`${data.total.files} berkas · ${data.campaigns.length} campaign`}
        />
        <Stat
          label="Sisa disk server"
          value={disk ? size(disk.freeBytes) : '–'}
          hint={
            disk ? `dari ${size(disk.totalBytes)} · terpakai ${usedPercent}%` : 'Tidak bisa dibaca'
          }
        />
        <Stat
          label="Menunggu dihapus"
          value={size(data.overdue.bytes)}
          hint={
            data.overdue.files > 0
              ? 'Sudah lewat masa simpan; dihapus otomatis tiap jam.'
              : 'Tidak ada video yang lewat masa simpan.'
          }
        />
      </div>
      {usedPercent !== null && usedPercent >= 85 && (
        <Alert variant="warning" className="mb-4">
          Disk server hampir penuh ({usedPercent}%). Render video bisa gagal; hapus berkas campaign
          lama atau perpendek masa simpan.
        </Alert>
      )}

      <Card className="mb-5 p-4">
        <h2 className="font-semibold text-slate-900">Masa simpan video setelah tayang</h2>
        <p className="mb-3 text-sm text-slate-500">
          Berlaku untuk video yang sudah berhasil diunggah ke semua platform tujuan. Video yang
          belum tayang (menunggu review, disetujui, ditunda) tidak pernah dihapus otomatis. Contoh
          video gaya dan sisa berkas campaign yang sudah selesai ikut dihapus setelah masa simpan
          dihitung dari tanggal campaign selesai.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <SelectField
            label="Hapus video"
            className="min-w-64"
            value={retentionValue(data.retentionDays)}
            disabled={busy === 'retention'}
            onChange={(event) =>
              void run('retention', () =>
                storageService.setRetention(parseRetention(event.target.value)),
              )
            }
          >
            {MEDIA_RETENTION_OPTIONS.map((days) => (
              <option key={retentionValue(days)} value={retentionValue(days)}>
                {mediaRetentionLabel(days)}
              </option>
            ))}
          </SelectField>
          {busy === 'retention' && <Spinner className="mb-2.5 size-5 text-slate-400" />}
        </div>
        <p className="mt-2 text-xs text-slate-500">Lokasi berkas di server: {data.mediaDir}</p>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold text-slate-900">Pemakaian per campaign</h2>
        {data.campaigns.length === 0 ? (
          <EmptyState
            icon="folder"
            title="Belum ada video tersimpan"
            description="Video campaign muncul di sini setelah dirender."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Campaign</th>
                  <th className="py-2 pr-3 text-right font-medium">Total</th>
                  <th className="py-2 pr-3 text-right font-medium">Belum tayang</th>
                  <th className="py-2 pr-3 text-right font-medium">Sudah tayang</th>
                  <th className="py-2 pr-3 text-right font-medium">Contoh gaya</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.campaigns.map((item) => (
                  <tr key={item.campaignId}>
                    <td className="py-2 pr-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.projectId ? (
                          <Link
                            to={`/social/manager/${item.projectId}`}
                            className="font-medium text-slate-900 hover:underline"
                          >
                            {campaignName(item)}
                          </Link>
                        ) : (
                          <span className="font-medium text-slate-600">{campaignName(item)}</span>
                        )}
                        {item.status && (
                          <Badge color={item.deletable ? 'gray' : 'green'}>
                            {SM_CAMPAIGN_STATUS_LABELS[item.status as SmCampaignStatus] ??
                              item.status}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">{item.total.files} berkas</p>
                    </td>
                    <td className="py-2 pr-3 text-right font-medium tabular-nums">
                      {size(item.total.bytes)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {size(item.pending.bytes)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{size(item.posted.bytes)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {size(item.samples.bytes)}
                    </td>
                    <td className="py-2 text-right">
                      {item.deletable && (
                        <Button
                          variant="dangerGhost"
                          size="sm"
                          loading={busy === item.campaignId}
                          onClick={() => setConfirm(item)}
                        >
                          Hapus berkas
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Berkas campaign yang masih berjalan tidak bisa dihapus manual karena masih dipakai untuk
          review dan posting.
        </p>
      </Card>

      <ConfirmDialog
        open={confirm !== null}
        title="Hapus semua berkas video campaign ini?"
        message={
          confirm
            ? `${campaignName(confirm)} · ${size(confirm.total.bytes)}. Video yang sudah tayang tetap ada di Instagram; hanya salinan di server yang dihapus.`
            : ''
        }
        confirmLabel="Hapus berkas"
        loading={confirm !== null && busy === confirm.campaignId}
        error={actionError}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          const id = confirm.campaignId;
          void run(id, () => storageService.deleteCampaignMedia(id)).then(
            (ok) => ok && setConfirm(null),
          );
        }}
      />
    </>
  );
}
