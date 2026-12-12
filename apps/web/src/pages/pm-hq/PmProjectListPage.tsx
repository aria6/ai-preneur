import {
  PERMISSIONS,
  PM_CLOSED_STATUSES,
  PM_PROJECT_STATUS_LABELS,
  type PmListFilter,
  type PmProjectStatus,
  type PmProjectSummaryDto,
} from '@ai-preneur/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import * as pmService from '../../services/pm-hq.service';
import { jobText, ProjectStatusBadge } from './pm-ui';

const POLL_MS = 10_000;

type View = 'decision' | 'running' | 'closed' | 'archived';
const VIEW_LABELS: Record<View, string> = {
  decision: 'Butuh keputusan',
  running: 'Berjalan',
  closed: 'Selesai',
  archived: 'Arsip',
};

function inView(project: PmProjectSummaryDto, view: View): boolean {
  const closed = PM_CLOSED_STATUSES.includes(project.status);
  if (view === 'decision') return project.openDecisions > 0;
  if (view === 'running') return !closed;
  return closed;
}

// ---- Stepper -----------------------------------------------------------------------------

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

/** Who the current step is waiting on: the user (review), the AI (drafting) or nobody. */
function stepTone(status: PmProjectStatus): { bar: string; text: string } {
  if (status.endsWith('_review')) return { bar: 'bg-amber-400', text: 'text-amber-800' };
  if (status.endsWith('_drafting')) return { bar: 'bg-violet-400', text: 'text-violet-800' };
  if (status === 'running') return { bar: 'bg-sky-500', text: 'text-sky-800' };
  return { bar: 'bg-emerald-500', text: 'text-emerald-800' };
}

function ProjectStepper({ status }: { status: PmProjectStatus }) {
  const current = STEP_OF[status];
  const cancelled = status === 'cancelled';
  const tone = stepTone(status);
  return (
    <ol className="flex gap-1" aria-label={`Tahap: ${PM_PROJECT_STATUS_LABELS[status]}`}>
      {STEPS.map((step, index) => {
        const done = !cancelled && (index < current || status === 'completed');
        const isCurrent = !cancelled && index === current && status !== 'completed';
        return (
          <li key={step} className="min-w-0 flex-1" aria-current={isCurrent ? 'step' : undefined}>
            <div
              className={cn(
                'h-1.5 rounded-full',
                done ? 'bg-emerald-500' : isCurrent ? tone.bar : 'bg-slate-100',
              )}
            />
            <p
              className={cn(
                'mt-1 truncate text-[11px]',
                isCurrent ? `font-medium ${tone.text}` : 'text-slate-400',
                done && 'text-slate-600',
              )}
            >
              {step}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

// ---- Rows --------------------------------------------------------------------------------

/** What the user is asked to do on a project with open decisions. */
function decisionText(project: PmProjectSummaryDto): string {
  if (project.status.endsWith('_review')) return PM_PROJECT_STATUS_LABELS[project.status];
  return `${project.openDecisions} keputusan menunggu`;
}

function DecisionPanel({ projects }: { projects: PmProjectSummaryDto[] }) {
  if (projects.length === 0) return null;
  return (
    <section className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 sm:p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900">
        <Icon name="alert" className="size-4" />
        {projects.length} project menunggu keputusan anda
      </h2>
      <ul className="space-y-1.5">
        {projects.map((project) => (
          <li key={project.id}>
            <Link
              to={`/pm-hq/projects/${project.id}`}
              className="group flex items-center gap-3 rounded-lg bg-white px-3 py-2 text-sm shadow-xs hover:ring-1 hover:ring-amber-300 focus-visible:outline-2 focus-visible:outline-primary-500"
            >
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium text-slate-900">{project.title}</span>
                <span className="text-slate-500"> · {decisionText(project)}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-amber-800 group-hover:text-amber-900">
                Review <Icon name="chevronRight" className="size-3.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProjectRow({ project }: { project: PmProjectSummaryDto }) {
  const { total, done } = project.taskCounts;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <Link
      to={`/pm-hq/projects/${project.id}`}
      className="group block rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-semibold text-slate-900 group-hover:text-primary-700">
            {project.title}
          </h2>
          <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">
            <span className="text-slate-400">Sasaran: </span>
            {project.goal}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <ProjectStatusBadge status={project.status} />
          {project.openDecisions > 0 && !project.status.endsWith('_review') && (
            <Badge color="amber">{project.openDecisions} butuh keputusan</Badge>
          )}
        </div>
      </div>

      <div className="mt-3">
        <ProjectStepper status={project.status} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
        {total > 0 && (
          <span className="inline-flex items-center gap-2">
            <span className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
              <span
                className="block h-full rounded-full bg-sky-500"
                style={{ width: `${percent}%` }}
              />
            </span>
            {done}/{total} tugas
          </span>
        )}
        {project.ideaTitle && (
          <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-violet-50 px-2 py-0.5 text-violet-800">
            <Icon name="lightbulb" className="size-3.5 shrink-0" />
            <span className="truncate">{project.ideaTitle}</span>
          </span>
        )}
        <span>Dibuat {formatDateTime(project.createdAt)}</span>
        {project.activeJob && (
          <span className="inline-flex items-center gap-1 text-violet-700">
            <Spinner className="size-3" /> {jobText(project.activeJob)}
          </span>
        )}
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
  const view = (
    ['decision', 'running', 'closed', 'archived'].includes(searchParams.get('lihat') ?? '')
      ? searchParams.get('lihat')
      : 'running'
  ) as View;
  const filter: PmListFilter = view === 'archived' ? 'archived' : 'active';

  const [loaded, setLoaded] = useState<{
    filter: PmListFilter;
    items: PmProjectSummaryDto[] | null;
    error: string | null;
  } | null>(null);
  const current = loaded?.filter === filter ? loaded : null;
  const items = current?.items ?? null;
  const hasActive = items?.some((p) => p.activeJob !== null) ?? false;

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

  const visible = useMemo(
    () => (items ? (view === 'archived' ? items : items.filter((p) => inView(p, view))) : null),
    [items, view],
  );

  /** Counts per tab (archive is a separate list, so it has none). */
  const counts = useMemo(() => {
    if (!items || filter !== 'active') return null;
    return {
      decision: items.filter((p) => inView(p, 'decision')).length,
      running: items.filter((p) => inView(p, 'running')).length,
      closed: items.filter((p) => inView(p, 'closed')).length,
    } as Partial<Record<View, number>>;
  }, [items, filter]);

  const decisions = useMemo(
    () => (view === 'running' && items ? items.filter((p) => p.openDecisions > 0) : []),
    [items, view],
  );

  const addButton = canManage && (
    <Button onClick={() => navigate('/pm-hq/projects/baru')}>
      <Icon name="plus" className="size-4" /> Project baru
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Project Manager HQ"
        description="Tindak lanjuti ide atau sasaran: AI menyusun charter dan rencana delegasi, anda mengkonfirmasi setiap langkah."
        actions={addButton}
      />

      <DecisionPanel projects={decisions} />

      <div
        className="mb-5 ml-auto flex w-fit flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
        role="group"
        aria-label="Filter project"
      >
        {(Object.keys(VIEW_LABELS) as View[]).map((key) => {
          const count = counts?.[key];
          const active = view === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() =>
                setSearchParams(key === 'running' ? {} : { lihat: key }, { replace: true })
              }
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm sm:px-4',
                active
                  ? 'bg-primary-600 font-medium text-white'
                  : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              {VIEW_LABELS[key]}
              {count !== undefined && count > 0 && (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-xs tabular-nums',
                    active
                      ? 'bg-white/20 text-white'
                      : key === 'decision'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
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
          title={view === 'running' ? 'Belum ada project berjalan' : 'Tidak ada project di sini'}
          description="Buat project dari ide di Bank Idea (tombol “Tindak lanjuti ke PM HQ”) atau langsung dari sini."
          action={view === 'running' ? addButton : undefined}
        />
      )}
      {visible && visible.length > 0 && (
        <div className="space-y-3">
          {visible.map((project) => (
            <ProjectRow key={project.id} project={project} />
          ))}
        </div>
      )}
    </>
  );
}
