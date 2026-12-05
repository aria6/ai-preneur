import { PM_DECISION_KIND_LABELS, type PmDecisionDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import * as pmService from '../../services/pm-hq.service';

const POLL_MS = 30_000;

const RESOLUTION_TEXT = {
  approved: 'Disetujui',
  revised: 'Direvisi',
  cancelled: 'Dibatalkan',
} as const;

/** Where a decision is reviewed: the project, or the Social Media Manager page. */
function decisionLink(decision: PmDecisionDto): string {
  if (decision.kind === 'sm_content_review' || decision.kind === 'sm_content_issue')
    return decision.status === 'open'
      ? `/social/manager/${decision.projectId}?konten=${decision.refId}`
      : `/social/manager/${decision.projectId}`;
  if (decision.kind.startsWith('sm_'))
    return decision.status === 'open'
      ? `/social/manager/${decision.projectId}?buka=strategi`
      : `/social/manager/${decision.projectId}`;
  return decision.status === 'open'
    ? `/pm-hq/projects/${decision.projectId}?buka=${decision.kind}:${decision.refId}`
    : `/pm-hq/projects/${decision.projectId}`;
}

export function PmInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('lihat') === 'riwayat' ? 'resolved' : 'open';
  const [loaded, setLoaded] = useState<{
    status: 'open' | 'resolved';
    items: PmDecisionDto[] | null;
    error: string | null;
  } | null>(null);
  const current = loaded?.status === status ? loaded : null;

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      pmService
        .listDecisions(status, controller.signal)
        .then((items) => setLoaded({ status, items, error: null }))
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setLoaded({ status, items: null, error: errorMessage(error) });
        });
    void load();
    const timer = status === 'open' ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [status]);

  const items = current?.items ?? null;

  return (
    <>
      <PageHeader
        title="Inbox Keputusan"
        description="Semua yang menunggu konfirmasi anda dari seluruh project: charter, rencana delegasi, hasil tugas, dan laporan akhir."
      />

      <div
        className="mb-5 ml-auto flex w-fit rounded-lg border border-slate-300 bg-white p-0.5"
        role="group"
        aria-label="Filter keputusan"
      >
        {(['open', 'resolved'] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={status === key}
            onClick={() =>
              setSearchParams(key === 'open' ? {} : { lihat: 'riwayat' }, { replace: true })
            }
            className={cn(
              'h-8 rounded-md px-4 text-sm',
              status === key
                ? 'bg-primary-600 font-medium text-white'
                : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            {key === 'open' ? 'Menunggu' : 'Riwayat'}
          </button>
        ))}
      </div>

      {current?.error && <Alert className="mb-4">{current.error}</Alert>}
      {!items && !current?.error && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      )}
      {items && items.length === 0 && (
        <EmptyState
          icon="inbox"
          title={status === 'open' ? 'Tidak ada yang menunggu keputusan' : 'Belum ada riwayat'}
          description={
            status === 'open'
              ? 'Kalau AI selesai menyusun sesuatu yang perlu anda konfirmasi, muncul di sini.'
              : undefined
          }
        />
      )}
      {items && items.length > 0 && (
        <ul className="space-y-2">
          {items.map((decision) => (
            <li key={decision.id}>
              <Link
                to={decisionLink(decision)}
                className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge color={decision.status === 'open' ? 'amber' : 'gray'}>
                      {PM_DECISION_KIND_LABELS[decision.kind]}
                    </Badge>
                    {decision.resolution && (
                      <Badge color={decision.resolution === 'approved' ? 'green' : 'gray'}>
                        {RESOLUTION_TEXT[decision.resolution]}
                      </Badge>
                    )}
                  </span>
                  <span className="mt-1 block font-medium text-slate-900 group-hover:text-primary-700">
                    {decision.title}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {decision.projectTitle} ·{' '}
                    {formatDateTime(decision.resolvedAt ?? decision.createdAt)}
                  </span>
                </span>
                <Icon name="chevronRight" className="size-4 shrink-0 text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
