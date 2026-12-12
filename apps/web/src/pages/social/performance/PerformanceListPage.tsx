import type { InstagramOverviewDto, SocialAccountItemDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../../components/ui/feedback';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import * as accountsService from '../../../services/social-accounts.service';
import * as performanceService from '../../../services/social-performance.service';
import { formatMetric } from './performance-ui';

/** Followers, 7-day views and interactions of an Instagram account. */
function InstagramQuickStats({ account }: { account: SocialAccountItemDto }) {
  const usable = account.status === 'connected';
  const [overview, setOverview] = useState<InstagramOverviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!usable) return;
    const controller = new AbortController();
    performanceService
      .getInstagramOverview(account.id, { days: 7, signal: controller.signal })
      .then(setOverview)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [account.id, usable]);

  if (!usable)
    return <p className="text-xs text-red-600">{account.lastError ?? 'Perlu token baru.'}</p>;
  if (error) return <p className="line-clamp-2 text-xs text-amber-700">{error}</p>;
  if (!overview) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <Spinner className="size-4" /> Mengambil data Instagram…
      </div>
    );
  }

  const stats = [
    { label: 'Pengikut', value: overview.profile.followersCount },
    { label: 'Views 7 hari', value: overview.totals.views },
    { label: 'Interaksi 7 hari', value: overview.totals.totalInteractions },
  ];
  return (
    <dl className="grid grid-cols-3 gap-3">
      {stats.map((stat) => (
        <div key={stat.label}>
          <dt className="text-xs text-slate-500">{stat.label}</dt>
          <dd className="font-semibold text-slate-900 tabular-nums">{formatMetric(stat.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function AccountPerformanceCard({ account }: { account: SocialAccountItemDto }) {
  return (
    <Link
      to={`/social/performance/${account.id}`}
      className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500"
    >
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <Badge color="violet">Instagram</Badge>
        {account.usage.ideas.length > 0 &&
          `Ide ${account.usage.ideas.map((idea) => `#${idea.ideaNumber}`).join(', ')}`}
      </p>
      <h2 className="mt-1 truncate font-semibold text-slate-900 group-hover:text-primary-700">
        @{account.username ?? account.externalAccountId}
      </h2>
      <div className="mt-4 border-t border-slate-100 pt-4">
        <InstagramQuickStats account={account} />
      </div>
    </Link>
  );
}

/** Performance AIgent: one card per account (Akun Sosial Media). */
export function PerformanceListPage() {
  const [accounts, setAccounts] = useState<SocialAccountItemDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    accountsService
      .listAccounts(controller.signal)
      .then((items) => setAccounts(items.filter((item) => item.platform === 'instagram')))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <PageHeader
        title="Performance AIgent"
        description="Performa setiap akun media sosial, diambil langsung dari platform."
      />

      {loadError ? (
        <Alert>{loadError}</Alert>
      ) : accounts === null ? (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      ) : accounts.length === 0 ? (
        <EmptyState
          icon="chart"
          title="Belum ada akun"
          description="Tambahkan akun di menu Akun Sosial Media untuk melihat performanya di sini."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <AccountPerformanceCard key={account.id} account={account} />
          ))}
        </div>
      )}
    </>
  );
}
