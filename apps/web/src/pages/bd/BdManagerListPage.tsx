import { type BdMandateItemDto } from '@ai-preneur/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import * as bdService from '../../services/pm-bd.service';
import { CaseStatusBadge, monthText, rupiah, StageStepper, VerdictBadge } from './bd-ui';

const POLL_MS = 15_000;

type Tab = 'decision' | 'running' | 'closed';
const TAB_LABELS: Record<Tab, string> = {
  decision: 'Butuh keputusan',
  running: 'Berjalan',
  closed: 'Selesai',
};

const closed = (item: BdMandateItemDto) =>
  item.case?.status === 'completed' ||
  item.case?.status === 'cancelled' ||
  item.project.status === 'cancelled' ||
  item.project.status === 'completed';

function inTab(item: BdMandateItemDto, tab: Tab): boolean {
  if (tab === 'decision') return item.openDecisions > 0;
  if (tab === 'running') return !closed(item);
  return closed(item);
}

const CARD_BASE =
  'group flex flex-col rounded-xl border bg-white p-4 shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500';

function CaseCard({ item }: { item: BdMandateItemDto }) {
  const c = item.case;
  return (
    <Link
      to={`/bd/manager/${item.project.id}`}
      className={cn(
        CARD_BASE,
        item.openDecisions > 0
          ? 'border-amber-300'
          : c?.status === 'completed'
            ? 'border-emerald-300'
            : c?.status === 'drafting'
              ? 'border-dashed border-violet-300'
              : 'border-slate-200',
      )}
    >
      <div className="flex gap-3">
        <span
          className={cn(
            'inline-flex size-12 shrink-0 items-center justify-center rounded-full',
            c?.status === 'drafting' || item.working
              ? 'bg-violet-50 text-violet-600'
              : 'bg-slate-50 text-slate-500',
          )}
        >
          {c?.status === 'drafting' || item.working ? (
            <Spinner className="size-5" />
          ) : (
            <Icon name="chart" className="size-5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-primary-700">
            {item.project.title}
          </h2>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <CaseStatusBadge status={c?.status ?? null} />
            {c?.verdict && <VerdictBadge verdict={c.verdict} />}
            {item.openDecisions > 0 && c?.status !== 'review' && (
              <Badge color="amber">Butuh keputusan</Badge>
            )}
          </span>
        </div>
      </div>
      <div className="mt-3">
        <StageStepper status={c?.status ?? null} stage={c?.stage ?? 'model'} />
      </div>
      <div className="flex-1" />
      <div className="mt-3 flex flex-col gap-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
        {c && c.totalCapital !== null ? (
          <span>
            Total modal {rupiah(c.totalCapital)} · balik modal{' '}
            {monthText(c.paybackMonth).toLowerCase()}
          </span>
        ) : (
          <span>Angka proyeksi belum ada</span>
        )}
        <span>Mandat masuk {formatDateTime(item.mandate.createdAt)}</span>
      </div>
    </Link>
  );
}

/** BD Manager AIgent: the mandates PM HQ sent to the business development department. */
export function BdManagerListPage() {
  const [items, setItems] = useState<BdMandateItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const working = items?.some((item) => item.working || item.case?.status === 'drafting') ?? false;

  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('view');
  const tab: Tab = raw === 'decision' || raw === 'closed' ? raw : 'running';
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query);

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      bdService
        .listMandates(controller.signal)
        .then((list) => {
          setItems(list);
          setError(null);
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted) setError(errorMessage(reason));
        });
    void load();
    const timer = working ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [working]);

  const visible = useMemo(() => {
    if (!items) return null;
    const q = debouncedQuery.trim().toLowerCase();
    return items.filter(
      (item) => inTab(item, tab) && (!q || item.project.title.toLowerCase().includes(q)),
    );
  }, [items, tab, debouncedQuery]);

  const decisionCount = items?.filter((item) => item.openDecisions > 0).length ?? 0;

  return (
    <>
      <PageHeader
        title="BD Manager AIgent"
        description="Mandat Business Development dari Project Manager HQ disusun jadi business case: model bisnis, kebutuhan modal, harga, proyeksi, dan kesimpulan — anda review tiap tahap."
      />

      {items && items.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              aria-label="Cari business case"
              placeholder="Cari judul project"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
          </div>
          <div
            className="ml-auto flex w-fit flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
            role="group"
            aria-label="Filter business case"
          >
            {(Object.keys(TAB_LABELS) as Tab[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() =>
                  setSearchParams(key === 'running' ? {} : { view: key }, { replace: true })
                }
                className={cn(
                  'inline-flex h-8 items-center rounded-md px-3 text-sm sm:px-4',
                  tab === key
                    ? 'bg-primary-600 font-medium text-white'
                    : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {TAB_LABELS[key]}
                {key === 'decision' && decisionCount > 0 && (
                  <span
                    className={cn(
                      'ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums',
                      tab === key ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800',
                    )}
                  >
                    {decisionCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <Alert className="mb-4">{error}</Alert>}
      {!items && !error && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      )}
      {items && items.length === 0 && (
        <EmptyState
          icon="chart"
          title="Belum ada mandat"
          description="Mandat muncul di sini setelah anda menyetujui Rencana Delegasi project PM HQ yang memakai Business Development AIgency — misalnya perintah “bawa ide ini ke BD untuk dianalisa proyeksi bisnisnya”."
        />
      )}
      {visible && items && items.length > 0 && visible.length === 0 && (
        <EmptyState
          icon="chart"
          title={
            query.trim() ? 'Tidak ada business case yang cocok' : 'Tidak ada business case di sini'
          }
          description="Coba tab lain atau ubah kata pencarian."
        />
      )}
      {visible && visible.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => (
            <CaseCard key={item.mandate.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}
