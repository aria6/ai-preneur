import {
  PM_DECISION_KIND_LABELS,
  type PmDecisionDto,
  type PmDecisionKind,
} from '@ai-preneur/shared';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import * as pmService from '../../services/pm-hq.service';
import { stageCaption } from './pm-ui';

const POLL_MS = 30_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Content scheduled within this many days is flagged and moved up. */
const URGENT_DAYS = 3;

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

// ---- Kinds -------------------------------------------------------------------------------

/** Filter chips; the two content kinds share one chip. */
type Chip = 'all' | 'charter' | 'delegation' | 'task' | 'report' | 'strategy' | 'content';
const CHIP_TEXT: Record<Chip, string> = {
  all: 'Semua',
  charter: 'Charter',
  delegation: 'Rencana delegasi',
  task: 'Hasil tugas',
  report: 'Laporan',
  strategy: 'Strategi campaign',
  content: 'Konten',
};
const CHIP_OF: Record<PmDecisionKind, Exclude<Chip, 'all'>> = {
  charter_review: 'charter',
  delegation_review: 'delegation',
  task_review: 'task',
  report_review: 'report',
  sm_strategy_review: 'strategy',
  sm_content_review: 'content',
  sm_content_issue: 'content',
};
const CHIPS = Object.keys(CHIP_TEXT) as Chip[];

const KIND_STYLE: Record<
  PmDecisionKind,
  { icon: Parameters<typeof Icon>[0]['name']; box: string; action: string }
> = {
  charter_review: { icon: 'edit', box: 'bg-violet-50 text-violet-700', action: 'Review' },
  delegation_review: { icon: 'users', box: 'bg-violet-50 text-violet-700', action: 'Review' },
  task_review: { icon: 'check', box: 'bg-sky-50 text-sky-700', action: 'Review' },
  report_review: { icon: 'chart', box: 'bg-emerald-50 text-emerald-700', action: 'Review' },
  sm_strategy_review: { icon: 'calendar', box: 'bg-pink-50 text-pink-700', action: 'Review' },
  sm_content_review: { icon: 'play', box: 'bg-pink-50 text-pink-700', action: 'Tinjau' },
  sm_content_issue: { icon: 'alert', box: 'bg-red-50 text-red-700', action: 'Buka' },
};

const isSocial = (kind: PmDecisionKind) => kind.startsWith('sm_');

// ---- Time helpers ------------------------------------------------------------------------

const shortDate = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function ageText(iso: string, now: number): string {
  const ms = Math.max(0, now - new Date(iso).getTime());
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / 60_000))} mnt`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} jam`;
  return `${Math.floor(ms / DAY)} hari`;
}

/** Days until the content is published (0 = today, negative = past schedule). */
function daysLeft(decision: PmDecisionDto, now: number): number | null {
  if (!decision.dueAt) return null;
  return Math.ceil((new Date(decision.dueAt).getTime() - now) / DAY);
}

function isUrgent(decision: PmDecisionDto, now: number): boolean {
  const days = daysLeft(decision, now);
  return decision.status === 'open' && days !== null && days <= URGENT_DAYS;
}

/** Most urgent first: content close to its schedule, then the longest waiting. */
function byUrgency(now: number) {
  return (a: PmDecisionDto, b: PmDecisionDto) => {
    const ua = isUrgent(a, now);
    const ub = isUrgent(b, now);
    if (ua !== ub) return ua ? -1 : 1;
    if (ua && ub) return new Date(a.dueAt!).getTime() - new Date(b.dueAt!).getTime();
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  };
}

// ---- Pieces ------------------------------------------------------------------------------

function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn('mt-0.5 text-2xl font-semibold tabular-nums', tone ?? 'text-slate-900')}>
        {value}
      </p>
    </div>
  );
}

function SubText({ decision, now }: { decision: PmDecisionDto; now: number }) {
  const agent = isSocial(decision.kind) ? 'Social Media Manager' : 'PM HQ';
  const days = daysLeft(decision, now);
  if (decision.dueAt && days !== null && decision.status === 'open') {
    const when =
      days < 0
        ? 'lewat jadwal'
        : days === 0
          ? 'hari ini'
          : days <= URGENT_DAYS
            ? `H-${days}`
            : null;
    return (
      <>
        {agent} · tayang {shortDate.format(new Date(decision.dueAt))}
        {when && (
          <span className={cn('font-medium', isUrgent(decision, now) && 'text-red-700')}>
            {' '}
            ({when})
          </span>
        )}
      </>
    );
  }
  return <>{agent}</>;
}

function DecisionRow({
  decision,
  now,
  showProject,
}: {
  decision: PmDecisionDto;
  now: number;
  showProject: boolean;
}) {
  const style = KIND_STYLE[decision.kind];
  const open = decision.status === 'open';
  const waitedLong = open && now - new Date(decision.createdAt).getTime() > DAY;
  return (
    <Link
      to={decisionLink(decision)}
      className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500"
    >
      <span
        className={cn(
          'inline-flex size-9 shrink-0 items-center justify-center rounded-lg',
          open ? style.box : 'bg-slate-100 text-slate-500',
        )}
      >
        <Icon name={style.icon} className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-900 group-hover:text-primary-700">
          {decision.title}
        </span>
        <span className="block truncate text-xs text-slate-500">
          {open ? (
            <>
              <span className="text-slate-400">
                {showProject ? decision.projectTitle : PM_DECISION_KIND_LABELS[decision.kind]}{' '}
                ·{' '}
              </span>
              <SubText decision={decision} now={now} />
            </>
          ) : (
            <>
              {showProject && `${decision.projectTitle} · `}
              Diputuskan {formatDateTime(decision.resolvedAt)}
            </>
          )}
        </span>
      </span>
      {open ? (
        <>
          <span
            className={cn(
              'hidden shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums sm:inline',
              waitedLong ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600',
            )}
            title={`Menunggu sejak ${formatDateTime(decision.createdAt)}`}
          >
            {ageText(decision.createdAt, now)}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 group-hover:border-primary-300 group-hover:text-primary-700">
            {style.action} <Icon name="chevronRight" className="size-3.5" />
          </span>
        </>
      ) : (
        decision.resolution && (
          <Badge color={decision.resolution === 'approved' ? 'green' : 'gray'}>
            {RESOLUTION_TEXT[decision.resolution]}
          </Badge>
        )
      )}
    </Link>
  );
}

function Panel({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {header}
      <div className="divide-y divide-slate-100">{children}</div>
    </section>
  );
}

// ---- Page --------------------------------------------------------------------------------

type Order = 'project' | 'oldest';

export function PmInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('lihat') === 'riwayat' ? 'resolved' : 'open';
  const [loaded, setLoaded] = useState<{
    status: 'open' | 'resolved';
    items: PmDecisionDto[] | null;
    error: string | null;
    at: number;
  } | null>(null);
  const current = loaded?.status === status ? loaded : null;

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query);
  const [chip, setChip] = useState<Chip>('all');
  const [order, setOrder] = useState<Order>('project');

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      pmService
        .listDecisions(status, controller.signal)
        .then((items) => setLoaded({ status, items, error: null, at: Date.now() }))
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setLoaded({ status, items: null, error: errorMessage(error), at: Date.now() });
        });
    void load();
    const timer = status === 'open' ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [status]);

  const items = current?.items ?? null;
  // "Now" as of the last load, so ages stay stable between polls.
  const now = current?.at ?? 0;

  const stats = useMemo(() => {
    const list = items ?? [];
    const oldest = list.reduce<string | null>(
      (min, d) => (min === null || d.createdAt < min ? d.createdAt : min),
      null,
    );
    return {
      total: list.length,
      project: list.filter((d) => !isSocial(d.kind)).length,
      social: list.filter((d) => isSocial(d.kind)).length,
      oldest: oldest ? ageText(oldest, now) : '—',
    };
  }, [items, now]);

  const chipCounts = useMemo(() => {
    const counts = new Map<Chip, number>([['all', items?.length ?? 0]]);
    for (const d of items ?? [])
      counts.set(CHIP_OF[d.kind], (counts.get(CHIP_OF[d.kind]) ?? 0) + 1);
    return counts;
  }, [items]);

  const visible = useMemo(() => {
    if (!items) return null;
    const q = debouncedQuery.trim().toLowerCase();
    return items.filter(
      (d) =>
        (chip === 'all' || CHIP_OF[d.kind] === chip) &&
        (!q || d.title.toLowerCase().includes(q) || d.projectTitle.toLowerCase().includes(q)),
    );
  }, [items, debouncedQuery, chip]);

  /** Open decisions grouped per project; groups ordered by their most urgent decision. */
  const groups = useMemo(() => {
    if (!visible || status !== 'open' || order !== 'project') return null;
    const sorted = visible.toSorted(byUrgency(now));
    const map = new Map<string, PmDecisionDto[]>();
    for (const d of sorted) map.set(d.projectId, [...(map.get(d.projectId) ?? []), d]);
    return [...map.values()];
  }, [visible, status, order, now]);

  const flat = useMemo(() => {
    if (!visible || groups) return null;
    return status === 'open' ? visible.toSorted(byUrgency(now)) : visible;
  }, [visible, groups, status, now]);

  const showTools = items !== null && items.length > 0;
  const shownChips = CHIPS.filter((key) => key === 'all' || (chipCounts.get(key) ?? 0) > 0);

  return (
    <>
      <PageHeader
        title="Inbox Keputusan"
        description="Semua yang menunggu konfirmasi anda dari seluruh project: charter, rencana delegasi, hasil tugas, laporan akhir, dan konten sosial media."
      />

      {showTools && status === 'open' && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Menunggu" value={stats.total} />
          <Stat label="Project dan rencana" value={stats.project} tone="text-violet-700" />
          <Stat label="Konten sosial" value={stats.social} tone="text-pink-700" />
          <Stat label="Terlama menunggu" value={stats.oldest} tone="text-amber-700" />
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {showTools && (
          <>
            <div className="relative min-w-48 flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                aria-label="Cari keputusan"
                placeholder="Cari keputusan atau project"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
              />
            </div>
            {status === 'open' && (
              <div
                className="flex rounded-lg border border-slate-300 bg-white p-0.5"
                role="group"
                aria-label="Susunan"
              >
                {(['project', 'oldest'] as Order[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={order === key}
                    onClick={() => setOrder(key)}
                    className={cn(
                      'h-8 rounded-md px-3 text-sm',
                      order === key
                        ? 'bg-primary-600 font-medium text-white'
                        : 'text-slate-600 hover:bg-slate-100',
                    )}
                  >
                    {key === 'project' ? 'Per project' : 'Paling mendesak'}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        <div
          className="ml-auto flex w-fit rounded-lg border border-slate-300 bg-white p-0.5"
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
      </div>

      {showTools && shownChips.length > 2 && (
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter jenis">
          {shownChips.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={chip === key}
              onClick={() => setChip(key)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                chip === key
                  ? 'border-primary-600 bg-primary-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-primary-300',
              )}
            >
              {CHIP_TEXT[key]}
              <span className={cn('tabular-nums', chip === key ? 'text-white/80' : 'opacity-60')}>
                {chipCounts.get(key) ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}
      {showTools && shownChips.length <= 2 && <div className="mb-2" />}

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
      {visible && items && items.length > 0 && visible.length === 0 && (
        <p className="py-10 text-center text-sm text-slate-500">
          Tidak ada keputusan yang cocok dengan filter.
        </p>
      )}

      {groups && groups.length > 0 && (
        <div className="space-y-3">
          {groups.map((group) => {
            const first = group[0]!;
            return (
              <Panel
                key={first.projectId}
                header={
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
                    <div className="min-w-0">
                      <Link
                        to={`/pm-hq/projects/${first.projectId}`}
                        className="block truncate text-sm font-semibold text-slate-900 hover:text-primary-700"
                      >
                        {first.projectTitle}
                      </Link>
                      <p className="text-xs text-slate-500">{stageCaption(first.projectStatus)}</p>
                    </div>
                    <Badge color="amber">{group.length} keputusan</Badge>
                  </div>
                }
              >
                {group.map((decision) => (
                  <DecisionRow
                    key={decision.id}
                    decision={decision}
                    now={now}
                    showProject={false}
                  />
                ))}
              </Panel>
            );
          })}
        </div>
      )}

      {flat && flat.length > 0 && (
        <Panel>
          {flat.map((decision) => (
            <DecisionRow key={decision.id} decision={decision} now={now} showProject />
          ))}
        </Panel>
      )}
    </>
  );
}
