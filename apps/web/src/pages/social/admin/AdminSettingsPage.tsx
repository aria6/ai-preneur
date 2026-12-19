import {
  PERMISSIONS,
  type AdminAccountDto,
  type AdminAutoLabel,
  type AdminAutoSettings,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { Alert, Card } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { SettingsLayout, useSettingsSection } from '../../../components/ui/SettingsLayout';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { cn } from '../../../lib/cn';
import { errorMessage } from '../../../lib/errors';
import * as adminService from '../../../services/social-admin.service';
import { useBackOrigin } from '../../../lib/back-origin';
import { AutoSection } from './AutoSection';
import { NotesSection } from './NotesSection';

const ADMIN_LIST = { to: '/social/admin', label: 'Admin Sosmed AIgent' };

const SECTIONS = [
  { id: 'otomatis', label: 'Mode Otomatis' },
  { id: 'catatan', label: 'Catatan Akun' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

const LABEL_HINT: Record<AdminAutoLabel, string> = {
  praise: 'pujian',
  question: 'pertanyaan',
  other: 'lainnya',
};

/** While the AI writes the Catatan Akun draft, the page checks again this often. */
const NOTES_POLL_MS = 5_000;

/**
 * Pengaturan Admin Sosmed of one account (gear on the account page): Mode Otomatis and Catatan
 * Akun, one at a time, picked in the side menu (kept short so the way back is always near).
 */
export function AdminSettingsPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.SOCIAL_ADMIN_MANAGE);
  const origin = useBackOrigin(ADMIN_LIST);
  const [account, setAccount] = useState<AdminAccountDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [poll, setPoll] = useState(0);
  const [auto, setAuto] = useState<AdminAutoSettings | null>(null);
  const [active, open] = useSettingsSection(SECTIONS);

  useEffect(() => {
    const controller = new AbortController();
    adminService
      .getAdminAccount(id, controller.signal)
      .then(setAccount)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id, poll]);

  const notesWorking =
    account?.admin.notesStatus === 'queued' || account?.admin.notesStatus === 'running';
  useEffect(() => {
    if (!notesWorking) return undefined;
    const timer = setTimeout(() => setPoll((value) => value + 1), NOTES_POLL_MS);
    return () => clearTimeout(timer);
  }, [notesWorking, account]);

  if (loadError && !account) {
    return (
      <div className="space-y-4">
        <Link
          to={`/social/admin/${id}${origin.suffix}`}
          className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
        >
          <Icon name="chevronLeft" className="size-4" /> Kembali
        </Link>
        <Alert>{loadError}</Alert>
      </div>
    );
  }
  if (!account) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );
  }

  const { admin } = account;
  const hints: Record<SectionId, string> = {
    otomatis: !auto
      ? '…'
      : auto.enabled
        ? `Aktif · ${
            [
              ...auto.commentLabels.map((label) => `komentar ${LABEL_HINT[label]}`),
              ...auto.dmLabels.map((label) => `DM ${LABEL_HINT[label]}`),
            ].join(', ') || 'belum ada kategori'
          }`
        : 'Nonaktif',
    catatan: notesWorking
      ? 'AI sedang menulis draf…'
      : !admin.notes.trim()
        ? 'Masih kosong'
        : admin.notesSource === 'ai'
          ? 'Draf AI, belum disimpan'
          : `Tersimpan · ${admin.notes.length.toLocaleString('id-ID')} karakter`,
  };

  return (
    <>
      <Link
        to={`/social/admin/${account.id}${origin.suffix}`}
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <Icon name="chevronLeft" className="size-4" /> @
        {account.username ?? account.externalAccountId}
      </Link>
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-slate-900">Pengaturan Admin Sosmed</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Berlaku untuk akun ini saja. Interval tarikan dan jeda kirim diatur di Peralatan →
          Pengaturan.
        </p>
      </div>

      <SettingsLayout
        label="Bagian pengaturan Admin Sosmed"
        sections={SECTIONS}
        active={active}
        hints={hints}
        onOpen={open}
      >
        {/* Both stay mounted (hidden when not open) so unsaved edits survive switching. */}
        <Card className={cn('p-4', active !== 'otomatis' && 'hidden')}>
          <AutoSection accountId={account.id} canManage={canManage} onSettings={setAuto} />
        </Card>
        <Card className={cn('p-4', active !== 'catatan' && 'hidden')}>
          <NotesSection account={account} canManage={canManage} onChanged={setAccount} />
        </Card>
      </SettingsLayout>
    </>
  );
}
