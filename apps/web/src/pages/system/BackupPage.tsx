import type { DatabaseBackupDto, DatabaseBackupOverviewDto } from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { Alert, Badge, Card, EmptyState, PageHeader } from '../../components/ui/feedback';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { errorMessage } from '../../lib/errors';
import * as backupService from '../../services/system-backup.service';

function size(bytes: number | null): string {
  if (bytes === null) return '–';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

function StatusBadge({ item, running }: { item: DatabaseBackupDto; running: boolean }) {
  if (item.status === 'success') return <Badge color="green">Berhasil</Badge>;
  if (item.status === 'failed') return <Badge color="red">Gagal</Badge>;
  // A 'running' row with nothing running = the server restarted mid-backup.
  return running ? <Badge color="amber">Berjalan</Badge> : <Badge>Terputus</Badge>;
}

const STEPS = [
  'Di VPS lama: klik "Backup & Download" dan simpan berkas .dump di laptop.',
  'Salin juga isi .env production (terutama kunci enkripsi akun sosial media) ke password manager. Tanpa .env yang sama, token akun sosial media hasil restore tidak bisa dibuka.',
  'Di VPS baru: siapkan server, clone repo, pasang .env yang sama, buat database kosong.',
  'Upload berkas .dump ke VPS baru, lalu jalankan: bash scripts/restore-ai-preneur.sh /path/ke/berkas.dump',
  'Jalankan deploy-ai-preneur seperti biasa (migrasi yang lebih baru dari backup ikut dijalankan).',
];

export function BackupPage() {
  const [data, setData] = useState<DatabaseBackupOverviewDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const reload = useCallback(() => {
    backupService
      .getBackups()
      .then(setData)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    backupService
      .getBackups(controller.signal)
      .then(setData)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  const backup = async () => {
    setActionError(null);
    setDone(false);
    setBusy(true);
    try {
      await backupService.downloadBackup();
      setDone(true);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
      reload();
    }
  };

  const header = (
    <PageHeader
      title="Backup Database"
      description="Buat salinan seluruh database production dan unduh ke komputer anda. Berkas backup tidak disimpan di server."
      actions={
        data && (
          <Button
            onClick={() => setConfirmOpen(true)}
            loading={busy}
            disabled={busy || data.running || !data.pgDumpVersion}
          >
            <Icon name="download" className="size-4" />
            Backup & Download
          </Button>
        )
      }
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

  const lastSuccess = data.items.find((item) => item.status === 'success');

  return (
    <>
      {header}
      {!data.pgDumpVersion && (
        <Alert className="mb-4">
          pg_dump belum terpasang di server, jadi backup belum bisa dibuat. Pasang dulu dengan
          perintah: sudo apt install postgresql-client (versinya harus sama atau lebih baru dari
          server PostgreSQL).
        </Alert>
      )}
      <ConfirmDialog
        open={confirmOpen}
        title="Buat backup database sekarang?"
        message="Server akan membuat salinan seluruh database production lalu mengunduhnya ke komputer anda. Berkas berisi semua data, termasuk token akun sosial media dan hash password, jadi simpan di tempat aman. Jangan tutup halaman sampai unduhan selesai."
        confirmLabel="Backup & Download"
        confirmVariant="primary"
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          void backup();
        }}
      />
      {busy && (
        <Alert variant="info" className="mb-4">
          Sedang membuat backup… Jangan tutup halaman ini sampai berkas terunduh.
        </Alert>
      )}
      {done && (
        <Alert variant="success" className="mb-4">
          Backup berhasil diunduh. Simpan berkasnya di tempat aman: isinya semua data, termasuk
          token akun sosial media dan hash password.
        </Alert>
      )}
      {actionError && <Alert className="mb-4">{actionError}</Alert>}

      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Backup terakhir
          </p>
          <p className="mt-1 text-xl font-semibold text-slate-900">
            {lastSuccess ? dateTime(lastSuccess.startedAt) : 'Belum pernah'}
          </p>
          {lastSuccess && (
            <p className="mt-0.5 text-xs text-slate-500">
              {size(lastSuccess.sizeBytes)} · oleh {lastSuccess.createdByName}
            </p>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">pg_dump</p>
          <p className="mt-1 text-sm font-medium text-slate-900">
            {data.pgDumpVersion ?? 'Tidak terpasang'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Alat yang dipakai server untuk backup.</p>
        </Card>
      </div>

      <Card className="mb-5 p-4">
        <h2 className="mb-2 font-semibold text-slate-900">Cara pindah ke VPS baru</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold text-slate-900">Riwayat backup</h2>
        {data.items.length === 0 ? (
          <EmptyState
            icon="database"
            title="Belum ada backup"
            description='Klik "Backup & Download" untuk membuat backup pertama.'
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Waktu</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 text-right font-medium">Ukuran</th>
                  <th className="py-2 pr-3 font-medium">Oleh</th>
                  <th className="py-2 font-medium">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="py-2 pr-3 whitespace-nowrap">{dateTime(item.startedAt)}</td>
                    <td className="py-2 pr-3">
                      <StatusBadge item={item} running={data.running} />
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{size(item.sizeBytes)}</td>
                    <td className="py-2 pr-3">{item.createdByName}</td>
                    <td className="py-2 text-xs break-all text-slate-500">
                      {item.error ?? item.fileName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
