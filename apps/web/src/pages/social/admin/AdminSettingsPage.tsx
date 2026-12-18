import { PERMISSIONS, type AdminAccountDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { Alert, Card } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { errorMessage } from '../../../lib/errors';
import * as adminService from '../../../services/social-admin.service';
import { AccountDetailHeader } from '../accounts/AccountDetailHeader';
import { AutoSection } from './AutoSection';
import { NotesSection } from './NotesSection';

/** While the AI writes the Catatan Akun draft, the page checks again this often. */
const NOTES_POLL_MS = 5_000;

/** Pengaturan Admin Sosmed of one account: Mode Otomatis and Catatan Akun, stacked. */
export function AdminSettingsPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.SOCIAL_ADMIN_MANAGE);
  const [account, setAccount] = useState<AdminAccountDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [poll, setPoll] = useState(0);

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

  return (
    <>
      <AccountDetailHeader
        backTo={`/social/admin/${account.id}`}
        backLabel="Kotak masuk Admin Sosmed"
        account={account}
      />
      <Card className="max-w-3xl p-5">
        <h2 className="font-semibold text-slate-900">Pengaturan Admin Sosmed</h2>
        <p className="text-sm text-slate-500">
          Berlaku untuk akun ini saja. Interval tarikan dan jeda kirim diatur di Peralatan →
          Pengaturan.
        </p>
        <div className="mt-5 divide-y divide-slate-100 [&>*]:py-6 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
          <AutoSection accountId={account.id} canManage={canManage} />
          <NotesSection account={account} canManage={canManage} onChanged={setAccount} />
        </div>
      </Card>
    </>
  );
}
