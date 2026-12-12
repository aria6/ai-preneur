import {
  PERMISSIONS,
  PM_CLOSED_STATUSES,
  PM_PROJECT_STATUS_LABELS,
  type PmListFilter,
  type PmProjectStatus,
  type PmProjectSummaryDto,
} from '@ai-preneur/shared';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import * as pmService from '../../services/pm-hq.service';
import { jobText, ProjectStatusBadge } from './pm-ui';

const POLL_MS = 10_000;

type Tab = 'decision' | 'running' | 'closed' | 'archived';
const TAB_LABELS: Record<Tab, string> = {
  decision: 'Butuh keputusan',
  running: 'Berjalan',
  closed: 'Selesai',
  archived: 'Arsip',
};

function inTab(project: PmProjectSummaryDto, tab: Tab): boolean {
  const closed = PM_CLOSED_STATUSES.includes(project.status);
  if (tab === 'decision') return project.openDecisions > 0;
  if (tab === 'running') return !closed;
  return closed;
}

type Sort = 'newest' | 'decision' | 'progress';
const SORT_LABELS: Record<Sort, string> = {
  newest: 'Terbaru',
  decision: 'Butuh keputusan dulu',
  progress: 'Progres tertinggi',
};

function progressOf(project: PmProjectSummaryDto): number {
  const { total, done } = project.taskCounts;
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

function sortProjects(items: PmProjectSummaryDto[], sort: Sort): PmProjectSummaryDto[] {
  if (sort === 'decision') return items.toSorted((a, b) => b.openDecisions - a.openDecisions);
  if (sort === 'progress') return items.toSorted((a, b) => progressOf(b) - progressOf(a));
  return items;
}

type View = 'grid' | 'list';
const VIEW_KEY = 'pm-hq.view';

function useListView(): [View, (next: View) => void] {
  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const update = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Storage unavailable: the choice just isn't remembered.
    }
  };
  return [view, update];
}

// ---- Stage colors ------------------------------------------------------------------------

type Tone = 'review' | 'drafting' | 'running' | 'done' | 'cancelled';

/** Who the project is waiting on right now. */
function toneOf(status: PmProjectStatus): Tone {
  if (status.endsWith('_review')) return 'review';
  if (status.endsWith('_drafting')) return 'drafting';
  if (status === 'running') return 'running';
  if (status === 'completed') return 'done';
  return 'cancelled';
}

const TONE_STYLES: Record<Tone, { bar: string; text: string; stroke: string; border: string }> = {
  review: {
    bar: 'bg-amber-400',
    text: 'text-amber-800',
    stroke: 'stroke-amber-500',
    border: 'border-amber-300',
  },
  drafting: {
    bar: 'bg-violet-400',
    text: 'text-violet-800',
    stroke: 'stroke-violet-500',
    border: 'border-dashed border-violet-300',
  },
  running: {
    bar: 'bg-sky-500',
    text: 'text-sky-800',
    stroke: 'stroke-sky-500',
    border: 'border-slate-200',
  },
  done: {
    bar: 'bg-emerald-500',
    text: 'text-emerald-800',
    stroke: 'stroke-emerald-500',
    border: 'border-emerald-300',
  },
  cancelled: {
    bar: 'bg-slate-300',
    text: 'text-slate-500',
    stroke: 'stroke-slate-300',
    border: 'border-slate-200',
  },
};

function cardBorder(project: PmProjectSummaryDto): string {
  if (project.openDecisions > 0) return 'border-amber-300';
  return TONE_STYLES[toneOf(project.status)].border;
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

/** Share of tasks done as a ring; AI drafting shows a spinner instead. */
function ProgressRing({ project }: { project: PmProjectSummaryDto }) {
  const tone = toneOf(project.status);
  if (tone === 'drafting' || (project.activeJob && project.taskCounts.total === 0)) {
    return (
      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600">
        <Spinner className="size-5" />
      </span>
    );
  }
  const percent = progressOf(project);
  const r = 20;
  const circumference = 2 * Math.PI * r;
  const filled = (percent / 100) * circumference;
  return (
    <span
      className="relative inline-flex size-12 shrink-0 items-center justify-center"
      aria-label={`${percent}% tugas selesai`}
    >
      <svg viewBox="0 0 48 48" className="absolute inset-0 size-12 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="5" className="stroke-slate-100" />
        {percent > 0 && (
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${circumference}`}
            className={TONE_STYLES[tone].stroke}
          />
        )}
      </svg>
      <span className="relative text-xs font-semibold text-slate-900 tabular-nums">{percent}%</span>
    </span>
  );
}

const STEPS = ['Charter', 'Delegasi', 'Berjalan', 'Laporan', 'Selesai'] as const;

/** Index of the step a status belongs to. */
const STEP_OF: Record<PmProjectStatus, number> = {
  charter_drafting: 0,
  charter_review: 0,
  delegation_drafting: 1,
  delegation_review: 1,
  running: 2,
  report_drafting: 3,
  report_review: 3,
  completed: 4,
  cancelled: -1,
};

/** Dots joined by a line + one caption ("Tahap 3 dari 5 · Berjalan"), so step names never truncate. */
function ProjectStepper({ status }: { status: PmProjectStatus }) {
  const current = STEP_OF[status];
  const cancelled = status === 'cancelled';
  const completed = status === 'completed';
  const tone = TONE_STYLES[toneOf(status)];
  const caption = cancelled
    ? 'Dibatalkan'
    : `Tahap ${current + 1} dari ${STEPS.length} · ${STEPS[current]}`;
  return (
    <div aria-label={`Tahap: ${PM_PROJECT_STATUS_LABELS[status]}`}>
      <ol className="flex items-center">
        {STEPS.map((step, index) => {
          const done = !cancelled && (index < current || completed);
          const isCurrent = !cancelled && index === current && !completed;
          return (
            <li
              key={step}
              title={step}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn('flex items-center', index > 0 && 'flex-1')}
            >
              {index > 0 && (
                <span
                  className={cn(
                    'h-0.5 flex-1',
                    done || isCurrent ? 'bg-emerald-400' : 'bg-slate-200',
                  )}
                />
              )}
              <span
                className={cn(
                  'shrink-0 rounded-full',
                  done && 'size-2.5 bg-emerald-500',
                  isCurrent && `size-3.5 border-[3px] border-current bg-white ${tone.text}`,
                  !done && !isCurrent && 'size-2.5 bg-slate-200',
                )}
              />
              <span className="sr-only">{step}</span>
            </li>
          );
        })}
      </ol>
      <p className={cn('mt-1.5 truncate text-xs font-medium', tone.text)}>{caption}</p>
    </div>
  );
}

function ProjectBadges({ project }: { project: PmProjectSummaryDto }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <ProjectStatusBadge status={project.status} />
      {project.openDecisions > 0 && (
        <Badge color="amber">{project.openDecisions} butuh keputusan</Badge>
      )}
      {project.archivedAt !== null && <Badge color="gray">Arsip</Badge>}
    </div>
  );
}

function IdeaChip({ title }: { title: string }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-violet-800">
      <Icon name="lightbulb" className="size-3.5 shrink-0" />
      <span className="truncate">{title}</span>
    </span>
  );
}

function ProjectMeta({ project }: { project: PmProjectSummaryDto }) {
  if (project.activeJob) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1 text-violet-700">
        <Spinner className="size-3 shrink-0" />
        <span className="truncate">{jobText(project.activeJob)}</span>
      </span>
    );
  }
  return <span>Dibuat {formatDateTime(project.createdAt)}</span>;
}

function taskText(project: PmProjectSummaryDto): string {
  const { total, done } = project.taskCounts;
  return total > 0 ? `${done}/${total} tugas` : 'Belum ada tugas';
}

const CARD_BASE =
  'group rounded-xl border bg-white shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500';

function ProjectCard({ project }: { project: PmProjectSummaryDto }) {
  return (
    <Link
      to={`/pm-hq/projects/${project.id}`}
      className={cn(CARD_BASE, 'flex flex-col p-4', cardBorder(project))}
    >
      <div className="flex gap-3">
        <ProgressRing project={project} />
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-primary-700">
            {project.title}
          </h2>
          <p className="mt-1 line-clamp-2 text-sm text-slate-500">{project.goal}</p>
        </div>
      </div>
      <div className="mt-3">
        <ProjectBadges project={project} />
      </div>
      <div className="mt-3">
        <ProjectStepper status={project.status} />
      </div>
      <div className="flex-1" />
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span className="shrink-0">{taskText(project)}</span>
        <ProjectMeta project={project} />
      </div>
      {project.ideaTitle && (
        <div className="mt-2 flex text-xs">
          <IdeaChip title={project.ideaTitle} />
        </div>
      )}
    </Link>
  );
}

function ProjectListRow({ project }: { project: PmProjectSummaryDto }) {
  return (
    <Link
      to={`/pm-hq/projects/${project.id}`}
      className={cn(CARD_BASE, 'flex items-center gap-4 px-4 py-3', cardBorder(project))}
    >
      <ProgressRing project={project} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate font-semibold text-slate-900 group-hover:text-primary-700">
            {project.title}
          </h2>
          <ProjectBadges project={project} />
        </div>
        <p className="mt-0.5 truncate text-sm text-slate-500">{project.goal}</p>
      </div>
      <div className="hidden w-56 shrink-0 sm:block">
        <ProjectStepper status={project.status} />
      </div>
      <div className="hidden w-40 shrink-0 flex-col items-end gap-1 text-xs text-slate-500 lg:flex">
        <span>{taskText(project)}</span>
        <ProjectMeta project={project} />
      </div>
    </Link>
  );
}

// ---- Page --------------------------------------------------------------------------------

export function PmProjectListPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.PM_HQ_MANAGE);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = (
    ['decision', 'running', 'closed', 'archived'].includes(searchParams.get('lihat') ?? '')
      ? searchParams.get('lihat')
      : 'running'
  ) as Tab;
  const filter: PmListFilter = tab === 'archived' ? 'archived' : 'active';

  const [loaded, setLoaded] = useState<{
    filter: PmListFilter;
    items: PmProjectSummaryDto[] | null;
    error: string | null;
  } | null>(null);
  const current = loaded?.filter === filter ? loaded : null;
  const items = current?.items ?? null;
  const hasActive = items?.some((p) => p.activeJob !== null) ?? false;

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query);
  const [sort, setSort] = useState<Sort>('newest');
  const [view, setView] = useListView();

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      pmService
        .listProjects(filter, { signal: controller.signal })
        .then((list) => setLoaded({ filter, items: list, error: null }))
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setLoaded({ filter, items: null, error: errorMessage(error) });
        });
    void load();
    const timer = hasActive ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [filter, hasActive]);

  const stats = useMemo(() => {
    const list = items ?? [];
    return {
      total: list.length,
      decision: list.filter((p) => inTab(p, 'decision')).length,
      running: list.filter((p) => inTab(p, 'running')).length,
      closed: list.filter((p) => inTab(p, 'closed')).length,
    };
  }, [items]);

  const visible = useMemo(() => {
    if (!items) return null;
    const q = debouncedQuery.trim().toLowerCase();
    const filtered = items.filter(
      (p) =>
        (tab === 'archived' || inTab(p, tab)) &&
        (!q ||
          p.title.toLowerCase().includes(q) ||
          p.goal.toLowerCase().includes(q) ||
          (p.ideaTitle?.toLowerCase().includes(q) ?? false)),
    );
    return sortProjects(filtered, sort);
  }, [items, tab, debouncedQuery, sort]);

  const addButton = canManage && (
    <Button onClick={() => navigate('/pm-hq/projects/baru')}>
      <Icon name="plus" className="size-4" /> Project baru
    </Button>
  );

  const showTools = items !== null && items.length > 0;
  const Item = view === 'grid' ? ProjectCard : ProjectListRow;

  return (
    <>
      <PageHeader
        title="Project Manager HQ"
        description="Tindak lanjuti ide atau sasaran: AI menyusun charter dan rencana delegasi, anda mengkonfirmasi setiap langkah."
        actions={addButton}
      />

      {showTools && filter === 'active' && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total project" value={stats.total} />
          <Stat label="Butuh keputusan" value={stats.decision} tone="text-amber-700" />
          <Stat label="Berjalan" value={stats.running} tone="text-sky-700" />
          <Stat label="Selesai" value={stats.closed} tone="text-emerald-700" />
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {showTools && (
          <>
            <div className="relative min-w-48 flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                aria-label="Cari project"
                placeholder="Cari judul, sasaran, atau ide"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
              />
            </div>
            <div className="relative">
              <select
                aria-label="Urutkan"
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
                className="h-9 cursor-pointer appearance-none rounded-lg border border-slate-300 bg-white pr-9 pl-3 text-sm text-slate-700 hover:border-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
              >
                {(Object.keys(SORT_LABELS) as Sort[]).map((key) => (
                  <option key={key} value={key}>
                    {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
              <Icon
                name="chevronDown"
                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400"
              />
            </div>
            <div
              className="flex rounded-lg border border-slate-300 bg-white p-0.5"
              role="group"
              aria-label="Tampilan"
            >
              {(['grid', 'list'] as View[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  aria-label={key === 'grid' ? 'Tampilan kartu' : 'Tampilan daftar'}
                  title={key === 'grid' ? 'Kartu' : 'Daftar'}
                  onClick={() => setView(key)}
                  className={cn(
                    'inline-flex h-8 w-9 items-center justify-center rounded-md',
                    view === key
                      ? 'bg-primary-600 text-white'
                      : 'text-slate-500 hover:bg-slate-100',
                  )}
                >
                  <Icon name={key} className="size-4" />
                </button>
              ))}
            </div>
          </>
        )}
        <div
          className="ml-auto flex w-fit flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
          role="group"
          aria-label="Filter project"
        >
          {(Object.keys(TAB_LABELS) as Tab[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() =>
                setSearchParams(key === 'running' ? {} : { lihat: key }, { replace: true })
              }
              className={cn(
                'h-8 rounded-md px-3 text-sm sm:px-4',
                tab === key
                  ? 'bg-primary-600 font-medium text-white'
                  : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              {TAB_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      {current?.error && <Alert className="mb-4">{current.error}</Alert>}
      {!visible && !current?.error && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      )}
      {visible && visible.length === 0 && (
        <EmptyState
          icon="briefcase"
          title={
            query.trim()
              ? 'Tidak ada project yang cocok'
              : tab === 'running'
                ? 'Belum ada project berjalan'
                : 'Tidak ada project di sini'
          }
          description="Buat project dari ide di Bank Idea (tombol “Tindak lanjuti ke PM HQ”) atau langsung dari sini."
          action={tab === 'running' && !query.trim() ? addButton : undefined}
        />
      )}
      {visible && visible.length > 0 && (
        <div className={view === 'grid' ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'space-y-2'}>
          {visible.map((project) => (
            <Item key={project.id} project={project} />
          ))}
        </div>
      )}
    </>
  );
}
