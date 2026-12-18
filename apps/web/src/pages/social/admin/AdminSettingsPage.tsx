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
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { cn } from '../../../lib/cn';
import { errorMessage } from '../../../lib/errors';
import * as adminService from '../../../services/social-admin.service';
import { AutoSection } from './AutoSection';
import { NotesSection } from './NotesSection';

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
 * Akun, with a side menu that jumps to each part — same layout as Pengaturan video.
 */
export function AdminSettingsPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.SOCIAL_ADMIN_MANAGE);
  const [account, setAccount] = useState<AdminAccountDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [poll, setPoll] = useState(0);
  const [auto, setAuto] = useState<AdminAutoSettings | null>(null);
  const [active, setActive] = useState<SectionId>('otomatis');

  // The side menu marks the part in view: the last one whose top has passed the upper part
  // of the screen (or the last one once the page is scrolled to the bottom).
  useEffect(() => {
    const onScroll = () => {
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let current: SectionId = SECTIONS[0].id;
      for (const section of SECTIONS) {
        const element = document.getElementById(section.id);
        if (element && element.getBoundingClientRect().top <= window.innerHeight * 0.3) {
          current = section.id;
        }
      }
      setActive(atBottom ? SECTIONS[1].id : current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
          to={`/social/admin/${id}`}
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
        to={`/social/admin/${account.id}`}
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

      <div className="gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-start">
        <nav
          aria-label="Bagian pengaturan Admin Sosmed"
          className="mb-4 flex gap-1 overflow-x-auto lg:sticky lg:top-6 lg:order-2 lg:mb-0 lg:flex-col"
        >
          {SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={() => setActive(section.id)}
              aria-current={active === section.id ? 'location' : undefined}
              className={cn(
                'shrink-0 rounded-lg border-l-2 px-3 py-2 text-sm font-medium',
                active === section.id
                  ? 'border-primary-600 bg-primary-50 text-primary-800'
                  : 'border-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              {section.label}
              <span className="block truncate text-xs font-normal text-slate-500">
                {hints[section.id]}
              </span>
            </a>
          ))}
        </nav>
        <div className="space-y-5">
          <div id="otomatis" className="scroll-mt-6">
            <Card className="p-4">
              <AutoSection accountId={account.id} canManage={canManage} onSettings={setAuto} />
            </Card>
          </div>
          <div id="catatan" className="scroll-mt-6">
            <Card className="p-4">
              <NotesSection account={account} canManage={canManage} onChanged={setAccount} />
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
