import type { AnalysisAccountDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../../components/ui/feedback';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as analysisService from '../../../services/social-analysis.service';
import { formatMetric } from '../performance/performance-ui';

function CollectionSummary({ account }: { account: AnalysisAccountDto }) {
  const summary = account.instagram;
  if (account.instagramRunning) {
    return (
      <p className="flex items-center gap-2 text-xs text-primary-700">
        <Spinner className="size-4" /> Sedang mengambil data…
      </p>
    );
  }
  if (!summary?.initialCompletedAt) {
    return <p className="text-xs text-slate-400">Data belum pernah diambil.</p>;
  }
  const stats = [
    { label: 'Komentar', value: summary.commentCount },
    { label: 'Percakapan DM', value: summary.conversationCount },
    { label: 'Pesan DM', value: summary.messageCount },
  ];
  return (
    <>
      <dl className="grid grid-cols-3 gap-3">
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt className="text-xs text-slate-500">{stat.label}</dt>
            <dd className="font-semibold text-slate-900 tabular-nums">
              {formatMetric(stat.value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-500">
        Diperbarui {formatDateTime(summary.lastSucceededAt)}
      </p>
    </>
  );
}

function AccountCollectionCard({ account }: { account: AnalysisAccountDto }) {
  return (
    <Link
      to={`/social/analysis/collection/${account.id}`}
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
      {account.status !== 'connected' && (
        <p className="mt-1 text-xs text-red-600">{account.lastError ?? 'Perlu token baru.'}</p>
      )}
      <div className="mt-4 border-t border-slate-100 pt-4">
        <CollectionSummary account={account} />
      </div>
    </Link>
  );
}

/** Data Collection AIgent: one card per account (Akun Sosial Media). */
export function DataCollectionListPage() {
  const [accounts, setAccounts] = useState<AnalysisAccountDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    analysisService
      .listAnalysisAccounts(controller.signal)
      .then(setAccounts)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <PageHeader
        title="Data Collection AIgent"
        description="Mengumpulkan komentar dan DM setiap akun media sosial ke database. Pengambilan pertama membaca 90 hari terakhir; setelah itu hanya data baru yang diambil."
      />

      {loadError ? (
        <Alert>{loadError}</Alert>
      ) : accounts === null ? (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      ) : accounts.length === 0 ? (
        <EmptyState
          icon="search"
          title="Belum ada akun"
          description="Tambahkan akun di menu Akun Sosial Media untuk mengumpulkan komentar dan DM-nya di sini."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <AccountCollectionCard key={account.id} account={account} />
          ))}
        </div>
      )}
    </>
  );
}
