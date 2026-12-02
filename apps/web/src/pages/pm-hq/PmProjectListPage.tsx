import {
  PERMISSIONS,
  PM_CLOSED_STATUSES,
  type PmListFilter,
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

function ProjectRow({ project }: { project: PmProjectSummaryDto }) {
  return (
    <Link
      to={`/pm-hq/projects/${project.id}`}
      className="group block rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="truncate font-semibold text-slate-900 group-hover:text-primary-700">
          {project.title}
        </h2>
        <ProjectStatusBadge status={project.status} />
        {project.openDecisions > 0 && (
          <Badge color="amber">{project.openDecisions} butuh keputusan</Badge>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-sm text-slate-600">{project.goal}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
        {[
          project.ideaTitle && `Ide: ${project.ideaTitle}`,
          project.taskCounts.total > 0 &&
            `${project.taskCounts.done}/${project.taskCounts.total} tugas selesai`,
          `Dibuat ${formatDateTime(project.createdAt)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        {project.activeJob && (
          <span className="inline-flex items-center gap-1 text-violet-700">
            · <Spinner className="size-3" /> {jobText(project.activeJob)}
          </span>
        )}
      </p>
    </Link>
  );
}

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

      <div
        className="mb-5 ml-auto flex w-fit flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
        role="group"
        aria-label="Filter project"
      >
        {(Object.keys(VIEW_LABELS) as View[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() =>
              setSearchParams(key === 'running' ? {} : { lihat: key }, { replace: true })
            }
            className={cn(
              'h-8 rounded-md px-4 text-sm',
              view === key
                ? 'bg-primary-600 font-medium text-white'
                : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            {VIEW_LABELS[key]}
          </button>
        ))}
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
