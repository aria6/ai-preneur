import type { AdminAccountDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../../components/ui/feedback';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as adminService from '../../../services/social-admin.service';

function AccountCard({ account }: { account: AdminAccountDto }) {
  const { admin, counts } = account;
  const stats = [
    { label: 'Perlu review', value: counts.review },
    { label: 'Terjadwal', value: counts.scheduled },
    { label: 'Gagal', value: counts.failed },
  ];
  return (
    <Link
      to={`/social/admin/${account.id}`}
      className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500"
    >
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <Badge color="violet">Instagram</Badge>
        {admin.enabled ? <Badge color="green">Aktif</Badge> : <Badge>Nonaktif</Badge>}
      </p>
      <h2 className="mt-1 truncate font-semibold text-slate-900 group-hover:text-primary-700">
        @{account.username ?? account.externalAccountId}
      </h2>
      {account.blockedReason && (
        <p className="mt-1 text-xs text-red-600">{account.blockedReason}</p>
      )}
      <div className="mt-4 border-t border-slate-100 pt-4">
        {admin.enabled ? (
          <>
            <dl className="grid grid-cols-3 gap-3">
              {stats.map((stat) => (
                <div key={stat.label}>
                  <dt className="text-xs text-slate-500">{stat.label}</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">{stat.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
              {account.pulling && <Spinner className="size-3.5" />}
              {account.pulling
                ? 'Sedang menarik komentar dan DM…'
                : `Terakhir ditarik ${formatDateTime(admin.lastPullAt)}`}
            </p>
          </>
        ) : (
          <p className="text-xs text-slate-400">Admin Sosmed belum dinyalakan untuk akun ini.</p>
        )}
      </div>
    </Link>
  );
}

/** Admin Sosmed AIgent: one card per Instagram account (Akun Sosial Media). */
export function AdminListPage() {
  const [accounts, setAccounts] = useState<AdminAccountDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminService
      .listAdminAccounts(controller.signal)
      .then(setAccounts)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <PageHeader
        title="Admin Sosmed AIgent"
        description="Membalas komentar dan DM. AI memilah mana yang perlu dibalas dan menulis drafnya; Anda yang menyetujui sebelum dikirim."
      />

      {loadError ? (
        <Alert>{loadError}</Alert>
      ) : accounts === null ? (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      ) : accounts.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="Belum ada akun"
          description="Tambahkan akun Instagram di menu Akun Sosial Media, lalu nyalakan Admin Sosmed di sini."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <AccountCard key={account.id} account={account} />
          ))}
        </div>
      )}
    </>
  );
}
