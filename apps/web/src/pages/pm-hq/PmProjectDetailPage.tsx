import {
  BANK_IDEA_LABEL_TEXT,
  PERMISSIONS,
  PM_CLOSED_STATUSES,
  PM_DECISION_KIND_LABELS,
  PM_JOB_KIND_LABELS,
  PM_MANDATE_STATUS_LABELS,
  type PmJobKind,
  type PmProjectDetailResponse,
  type PmTaskDto,
} from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { ActionMenu } from '../../components/ui/ActionMenu';
import { Button } from '../../components/ui/Button';
import { Alert, Badge, Card } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { notifyPmHqChanged } from '../../hooks/use-pm-inbox-count';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import { useBackOrigin } from '../../lib/back-origin';
import * as pmService from '../../services/pm-hq.service';
import { CharterPanel } from './charter-panel';
import { DelegationPanel, MandateCard } from './delegation-panel';
import {
  dayLabel,
  executorLabel,
  Field,
  jobText,
  ProjectStatusBadge,
  SuccessCriteriaList,
  TaskStatusBadge,
  mandateProgressText,
  taskProgress,
} from './pm-ui';
import { ReportPanel, ReportSummary } from './report-panel';
import { TaskPanel } from './task-panel';

const POLL_MS = 5_000;

type Panel =
  | { kind: 'brief' | 'charter' | 'delegation' | 'mandates' | 'report' | 'history' }
  | { kind: 'task'; taskId: string };

const PANEL_TITLES = {
  brief: 'Brief',
  charter: 'Charter',
  delegation: 'Rencana delegasi',
  mandates: 'Mandat departemen',
  report: 'Laporan akhir',
  history: 'Riwayat',
} as const;

const DRAFTING_JOB: Partial<Record<string, PmJobKind>> = {
  charter_drafting: 'charter',
  delegation_drafting: 'delegation',
  report_drafting: 'report',
};

function BackLink() {
  const { backTo, backLabel } = useBackOrigin({ to: '/pm-hq/projects', label: 'Projects' });
  return (
    <Link
      to={backTo}
      className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
    >
      <Icon name="chevronLeft" className="size-4" /> {backLabel}
    </Link>
  );
}

/** Opens the panel a link from the Inbox asks for (`?buka=charter_review:<id>`). */
function panelFromParam(value: string | null): Panel | null {
  if (!value) return null;
  const [kind, ref] = value.split(':');
  if (kind === 'charter_review') return { kind: 'charter' };
  if (kind === 'delegation_review') return { kind: 'delegation' };
  if (kind === 'report_review') return { kind: 'report' };
  if (kind === 'task_review' && ref) return { kind: 'task', taskId: ref };
  return null;
}

function needsPolling(detail: PmProjectDetailResponse): boolean {
  const { project, tasks } = detail;
  return (
    project.activeJob !== null ||
    project.status.endsWith('_drafting') ||
    tasks.some((task) => task.status === 'queued' || task.status === 'running')
  );
}

function ReviewCard({ title, text, onOpen }: { title: string; text: string; onOpen: () => void }) {
  return (
    <Card className="flex flex-col gap-3 border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-semibold text-amber-900">{title}</p>
        <p className="text-xs text-amber-800">{text}</p>
      </div>
      <Button onClick={onOpen}>
        <Icon name="eye" className="size-4" /> Review sekarang
      </Button>
    </Card>
  );
}

export function PmProjectDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.PM_HQ_MANAGE);

  const [detail, setDetail] = useState<PmProjectDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(() => panelFromParam(searchParams.get('buka')));
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | 'report' | null>(null);

  // The Inbox link is used once; drop it from the URL so a refresh does not reopen it.
  useEffect(() => {
    if (searchParams.has('buka'))
      setSearchParams(
        (current) => {
          current.delete('buka');
          return current;
        },
        { replace: true },
      );
  }, [searchParams, setSearchParams]);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setDetail(await pmService.getProject(id, signal));
        setLoadError(null);
      } catch (error) {
        if (!signal?.aborted) setLoadError(errorMessage(error));
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    pmService
      .getProject(id, controller.signal)
      .then((next) => {
        setDetail(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id]);

  const polling = detail ? needsPolling(detail) : false;
  useEffect(() => {
    if (!polling) return;
    const controller = new AbortController();
    const timer = setInterval(() => void reload(controller.signal), POLL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [polling, reload]);

  /** Runs an action, reloads, and refreshes the sidebar Inbox counter. */
  const act = async (key: string, action: () => Promise<unknown>, closePanel = false) => {
    setActionError(null);
    setBusy(key);
    try {
      await action();
      if (closePanel) setPanel(null);
      await reload();
      notifyPmHqChanged();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  if (loadError && !detail) {
    return (
      <>
        <BackLink />
        <Alert>{loadError}</Alert>
      </>
    );
  }
  if (!detail) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );
  }

  const { project, charters, delegationPlans, reports, mandates, tasks, jobs, decisions } = detail;
  const closed = PM_CLOSED_STATUSES.includes(project.status);
  const archived = project.archivedAt !== null;
  const running = project.status === 'running' && !archived;
  const approvedCharter = charters.find((c) => c.status === 'approved');
  const latestReport = reports[0];
  const draftingKind = DRAFTING_JOB[project.status];
  const lastDraftJob = draftingKind ? jobs.find((job) => job.kind === draftingKind) : undefined;
  const reviewTasks = tasks.filter((task) => task.status === 'review');
  const openTasks = tasks.filter(
    (task) => !['done', 'cancelled', 'waiting_department'].includes(task.status),
  );
  const selectedTask =
    panel?.kind === 'task' ? tasks.find((task) => task.id === panel.taskId) : undefined;
  const pendingCharter = charters.find((c) => c.status === 'pending');
  const pendingPlan = delegationPlans.find((p) => p.status === 'pending');
  const pendingReport = reports.find((r) => r.status === 'pending');

  const taskActions = (task: PmTaskDto) => ({
    approve: () => void act('task', () => pmService.approveTask(project.id, task.id), true),
    revise: (note: string) =>
      void act('task', () => pmService.reviseTask(project.id, task.id, note), true),
    retry: () => void act('task', () => pmService.retryTask(project.id, task.id)),
    cancel: () => void act('task', () => pmService.cancelTask(project.id, task.id)),
    updateOwner: (status: 'todo' | 'done' | 'cancelled', note: string) =>
      void act(
        'task',
        () => pmService.updateOwnerTask(project.id, task.id, { status, note }),
        status === 'done',
      ),
  });

  const navItems: { panel: Panel; label: string; meta: string; disabled?: boolean }[] = [
    { panel: { kind: 'brief' }, label: 'Brief', meta: 'Sasaran, objektif, durasi, ide asal' },
    {
      panel: { kind: 'charter' },
      label: 'Charter',
      meta: charters.length ? `${charters.length} versi` : 'Belum disusun',
      disabled: charters.length === 0,
    },
    {
      panel: { kind: 'delegation' },
      label: 'Rencana delegasi',
      meta: delegationPlans.length ? `${delegationPlans.length} versi` : 'Belum disusun',
      disabled: delegationPlans.length === 0,
    },
    {
      panel: { kind: 'mandates' },
      label: 'Mandat departemen',
      meta: mandates.length ? `${mandates.length} terkirim` : 'Tidak ada',
      disabled: mandates.length === 0,
    },
    {
      panel: { kind: 'report' },
      label: 'Laporan akhir',
      meta: reports.length ? `${reports.length} versi` : 'Belum disusun',
      disabled: reports.length === 0,
    },
    { panel: { kind: 'history' }, label: 'Riwayat', meta: 'Keputusan & proses AI' },
  ];

  const step = (() => {
    if (archived) return <Alert variant="info">Project diarsip. Pulihkan untuk mengubahnya.</Alert>;
    if (draftingKind) {
      const failed = !project.activeJob && lastDraftJob?.status === 'failed';
      return failed ? (
        <Alert>
          {PM_JOB_KIND_LABELS[draftingKind]} gagal:{' '}
          {lastDraftJob?.errorMessage ?? 'tidak diketahui'}
          {canManage && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void act('retry', () => pmService.retryStep(project.id))}
                loading={busy === 'retry'}
              >
                <Icon name="refresh" className="size-4" /> Coba lagi
              </Button>
              {project.status === 'report_drafting' && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void act('report', () => pmService.cancelReport(project.id))}
                  disabled={busy !== null}
                >
                  Kembali ke eksekusi
                </Button>
              )}
            </div>
          )}
        </Alert>
      ) : (
        <Card className="flex items-center gap-3 p-4">
          <Spinner className="size-5 text-violet-600" />
          <div>
            <p className="text-sm font-medium text-slate-900">
              {project.activeJob
                ? jobText(project.activeJob)
                : `${PM_JOB_KIND_LABELS[draftingKind]}…`}
            </p>
            <p className="text-xs text-slate-500">
              Halaman ini diperbarui otomatis; boleh ditinggal. Hasilnya masuk ke Inbox Keputusan.
            </p>
          </div>
        </Card>
      );
    }
    if (project.status === 'charter_review' && pendingCharter)
      return (
        <ReviewCard
          title={`Charter v${pendingCharter.version} menunggu konfirmasi`}
          text={'Setujui, ubah, atau minta AI merevisi.'}
          onOpen={() => setPanel({ kind: 'charter' })}
        />
      );
    if (project.status === 'delegation_review' && pendingPlan)
      return (
        <ReviewCard
          title={`Rencana delegasi v${pendingPlan.version} menunggu konfirmasi`}
          text={
            'Pilihan departemen, pembagian tugas, dan draf mandat — mandat baru dikirim setelah disetujui.'
          }
          onOpen={() => setPanel({ kind: 'delegation' })}
        />
      );
    if (project.status === 'report_review' && pendingReport)
      return (
        <ReviewCard
          title={`Laporan akhir v${pendingReport.version} menunggu konfirmasi`}
          text={'Setujui untuk menyelesaikan project, atau minta revisi.'}
          onOpen={() => setPanel({ kind: 'report' })}
        />
      );
    if (project.status === 'running') {
      const done = tasks.filter((t) => t.status === 'done').length;
      const staleCount =
        tasks.filter((t) => t.instructionStale && t.status !== 'cancelled').length +
        mandates.filter((m) => m.instructionStale).length;
      const syncJob = jobs.find((job) => job.kind === 'sync');
      const syncBanner =
        staleCount === 0 ? null : project.activeJob?.kind === 'sync' ||
          syncJob?.status === 'queued' ||
          syncJob?.status === 'running' ? (
          <div className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-800">
            <Spinner className="size-4" />
            {project.activeJob?.kind === 'sync' && project.activeJob.status === 'queued'
              ? jobText(project.activeJob)
              : 'Menyesuaikan instruksi AI dengan perubahan anda…'}
          </div>
        ) : (
          <Alert>
            Penyesuaian instruksi AI gagal: {syncJob?.errorMessage ?? 'tidak diketahui'}
            {canManage && (
              <div className="mt-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void act('retry', () => pmService.retryStep(project.id))}
                  loading={busy === 'retry'}
                >
                  <Icon name="refresh" className="size-4" /> Coba lagi
                </Button>
              </div>
            )}
          </Alert>
        );
      const active = tasks.filter((t) => t.status !== 'cancelled').length;
      return (
        <Card className="space-y-3 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Berjalan · {done}/{active} tugas selesai
              </p>
              <p className="text-xs text-slate-500">
                {project.startedAt ? `Mulai ${formatDateTime(project.startedAt)}. ` : ''}
                Kalau kerja sudah cukup, minta HQ menyusun laporan akhir yang menjawab sasaran.
              </p>
            </div>
            {canManage && (
              <Button
                onClick={() =>
                  openTasks.length > 0
                    ? setConfirm('report')
                    : void act('report', () => pmService.startReport(project.id))
                }
                loading={busy === 'report'}
                disabled={busy !== null}
              >
                <Icon name="sparkles" className="size-4" /> Susun laporan akhir
              </Button>
            )}
          </div>
          {syncBanner}
          {reviewTasks.length > 0 && (
            <div className="space-y-1.5 rounded-lg bg-amber-50 p-3">
              <p className="text-xs font-medium text-amber-900">Hasil tugas menunggu review:</p>
              {reviewTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => setPanel({ kind: 'task', taskId: task.id })}
                  className="flex w-full items-center justify-between gap-2 rounded-md bg-white px-3 py-2 text-left text-sm hover:bg-amber-100"
                >
                  <span>
                    {task.ref} · {task.title}
                  </span>
                  <Icon name="chevronRight" className="size-4 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </Card>
      );
    }
    if (project.status === 'completed' && latestReport)
      return (
        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Hasil project</h2>
            <Button variant="secondary" size="sm" onClick={() => setPanel({ kind: 'report' })}>
              Lihat laporan lengkap
            </Button>
          </div>
          <ReportSummary content={latestReport.content} />
        </Card>
      );
    if (project.status === 'cancelled')
      return (
        <Alert variant="warning">Project dibatalkan {formatDateTime(project.closedAt)}.</Alert>
      );
    return null;
  })();

  return (
    <>
      <BackLink />

      <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              {project.title}
            </h1>
            <ProjectStatusBadge status={project.status} />
            {archived && <Badge>Diarsip</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Dibuat {formatDateTime(project.createdAt)}
            {project.ideaSnapshot && (
              <>
                {' · Dari ide '}
                {project.bankIdeaId ? (
                  <Link
                    to={`/bank-idea/${project.bankIdeaId}`}
                    className="text-primary-700 hover:underline"
                  >
                    {project.ideaSnapshot.title}
                  </Link>
                ) : (
                  project.ideaSnapshot.title
                )}
              </>
            )}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-start gap-2 xl:shrink-0 xl:justify-end">
            {archived && (
              <Button
                variant="secondary"
                onClick={() => void act('archive', () => pmService.setArchived(project.id, false))}
                loading={busy === 'archive'}
                disabled={busy !== null}
              >
                <Icon name="folder" className="size-4" /> Pulihkan
              </Button>
            )}
            <ActionMenu
              items={
                closed
                  ? [
                      ...(archived
                        ? []
                        : [
                            {
                              label: 'Arsipkan',
                              icon: 'folder' as const,
                              onSelect: () =>
                                void act('archive', () => pmService.setArchived(project.id, true)),
                              disabled: busy !== null,
                            },
                          ]),
                      {
                        label: 'Hapus permanen',
                        icon: 'trash',
                        danger: true,
                        onSelect: () => setConfirm('delete'),
                        disabled: busy !== null,
                      },
                    ]
                  : [
                      {
                        label: 'Batalkan project',
                        icon: 'close',
                        danger: true,
                        onSelect: () => setConfirm('cancel'),
                        disabled: busy !== null,
                      },
                    ]
              }
            />
          </div>
        )}
      </div>

      {actionError && <Alert className="mb-4">{actionError}</Alert>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          {step}

          <Card className="p-5">
            <h2 className="text-xs font-medium tracking-wide text-slate-500 uppercase">Sasaran</h2>
            <p className="mt-1 whitespace-pre-line text-slate-900">{project.goal}</p>
            {project.objective && (
              <p className="mt-2 text-sm whitespace-pre-line text-slate-600">
                <span className="text-slate-500">Objektif: </span>
                {project.objective}
              </p>
            )}
          </Card>

          {tasks.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold text-slate-900">Tugas</h2>
              <ul className="divide-y divide-slate-100">
                {tasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => setPanel({ kind: 'task', taskId: task.id })}
                      className="flex w-full flex-col gap-1 rounded-lg px-2 py-2.5 text-left hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-slate-900">
                          {task.ref} · {task.title}
                        </span>
                        {task.summary && (
                          <span className="block text-sm text-slate-600">{task.summary}</span>
                        )}
                        <span className="block text-xs text-slate-500">
                          {executorLabel(task)} · {dayLabel(task.dueDay)}
                          {task.dependsOn.length > 0 && ` · setelah ${task.dependsOn.join(', ')}`}
                        </span>
                        {task.status === 'waiting_department' && taskProgress(task, mandates) && (
                          <span className="mt-0.5 block text-xs font-medium text-violet-700">
                            {mandateProgressText(taskProgress(task, mandates)!)}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {(task.status === 'queued' || task.status === 'running') && (
                          <Spinner className="size-4 text-violet-600" />
                        )}
                        <TaskStatusBadge
                          status={task.status}
                          progress={taskProgress(task, mandates)}
                        />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {approvedCharter && (
            <Card className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">Charter</h2>
                <Button variant="ghost" size="sm" onClick={() => setPanel({ kind: 'charter' })}>
                  Lihat lengkap
                </Button>
              </div>
              <dl className="space-y-3">
                {approvedCharter.content.hypothesis && (
                  <Field label="Hipotesis">{approvedCharter.content.hypothesis}</Field>
                )}
                <Field label="Bentuk output akhir">{approvedCharter.content.outputForm}</Field>
              </dl>
              <SuccessCriteriaList criteria={approvedCharter.content.successCriteria} />
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          <Card className="p-2">
            <h2 className="px-3 pt-3 pb-1 text-xs font-medium tracking-wide text-slate-500 uppercase">
              Lihat detail
            </h2>
            <nav className="flex flex-col">
              {navItems.map((item) => (
                <button
                  key={item.panel.kind}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => setPanel(item.panel)}
                  className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                >
                  <span>
                    <span className="block font-medium text-slate-800">{item.label}</span>
                    <span className="block text-xs text-slate-500">{item.meta}</span>
                  </span>
                  <Icon name="chevronRight" className="size-4 shrink-0 text-slate-400" />
                </button>
              ))}
            </nav>
          </Card>
        </aside>
      </div>

      <Modal
        open={panel !== null}
        onClose={() => setPanel(null)}
        size={panel?.kind === 'brief' || panel?.kind === 'history' ? 'lg' : 'xl'}
        busy={busy !== null}
        title={
          panel?.kind === 'task'
            ? selectedTask
              ? `${selectedTask.ref} · ${selectedTask.title}`
              : 'Tugas'
            : panel
              ? PANEL_TITLES[panel.kind]
              : ''
        }
      >
        {actionError && panel && <Alert className="mb-4">{actionError}</Alert>}
        {panel?.kind === 'brief' && (
          <dl className="space-y-4">
            {project.command && <Field label="Perintah asli">{project.command}</Field>}
            <Field label="Sasaran">{project.goal}</Field>
            <Field label="Objektif">{project.objective || '—'}</Field>
            <Field label="Durasi dari anda">
              {project.durationDays ? `${project.durationDays} hari` : '— (diusulkan AI)'}
            </Field>
            {project.ideaSnapshot && (
              <Field label="Ide asal (saat project dibuat)">
                <span className="font-medium">{project.ideaSnapshot.title}</span>
                {'\n'}
                {project.ideaSnapshot.summary}
                {project.ideaSnapshot.latestScore !== null && project.ideaSnapshot.latestLabel && (
                  <>
                    {'\n'}Skor Bank Idea {project.ideaSnapshot.latestScore} ·{' '}
                    {BANK_IDEA_LABEL_TEXT[project.ideaSnapshot.latestLabel]}
                  </>
                )}
              </Field>
            )}
          </dl>
        )}
        {panel?.kind === 'charter' && (
          <CharterPanel
            charters={charters}
            canReview={canManage && project.status === 'charter_review' && !archived}
            busy={busy === 'charter'}
            onApprove={(content) =>
              void act(
                'charter',
                () => pmService.approveCharter(project.id, content ? { content } : {}),
                true,
              )
            }
            onRevise={(note) =>
              void act('charter', () => pmService.reviseCharter(project.id, note), true)
            }
          />
        )}
        {panel?.kind === 'delegation' && (
          <DelegationPanel
            plans={delegationPlans}
            canReview={canManage && project.status === 'delegation_review' && !archived}
            busy={busy === 'delegation'}
            onApprove={(content) =>
              void act(
                'delegation',
                () => pmService.approveDelegation(project.id, content ? { content } : {}),
                true,
              )
            }
            onRevise={(note) =>
              void act('delegation', () => pmService.reviseDelegation(project.id, note), true)
            }
          />
        )}
        {panel?.kind === 'mandates' && (
          <div className="space-y-3">
            {mandates.map((mandate) => (
              <MandateCard
                key={mandate.id}
                mandate={mandate}
                footer={
                  <p className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge color={mandate.status === 'in_progress' ? 'green' : 'gray'}>
                      {PM_MANDATE_STATUS_LABELS[mandate.status]}
                    </Badge>
                    <span className="text-xs text-slate-500">
                      Dikirim {formatDateTime(mandate.createdAt)}
                    </span>
                    {mandate.department === 'social_media' && (
                      <Link
                        to={`/social/manager/${project.id}`}
                        className="text-xs font-medium text-primary-700 hover:underline"
                      >
                        Buka di Social Media Manager AIgent →
                      </Link>
                    )}
                    {mandate.department === 'business_development' && (
                      <Link
                        to={`/bd/manager/${project.id}`}
                        className="text-xs font-medium text-primary-700 hover:underline"
                      >
                        Buka di BD Manager AIgent →
                      </Link>
                    )}
                  </p>
                }
              />
            ))}
          </div>
        )}
        {panel?.kind === 'report' && (
          <ReportPanel
            reports={reports}
            canReview={canManage && project.status === 'report_review' && !archived}
            busy={busy === 'report'}
            onApprove={() => void act('report', () => pmService.approveReport(project.id), true)}
            onRevise={(note) =>
              void act('report', () => pmService.reviseReport(project.id, note), true)
            }
            onBackToRunning={() =>
              void act('report', () => pmService.cancelReport(project.id), true)
            }
          />
        )}
        {panel?.kind === 'task' &&
          (selectedTask ? (
            <TaskPanel
              key={selectedTask.id}
              task={selectedTask}
              progress={taskProgress(selectedTask, mandates)}
              projectId={project.id}
              canManage={canManage}
              projectRunning={running}
              busy={busy === 'task'}
              actions={taskActions(selectedTask)}
            />
          ) : (
            <p className="text-sm text-slate-500">Tugas tidak ditemukan.</p>
          ))}
        {panel?.kind === 'history' && (
          <div className="space-y-6">
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-900">Keputusan</h3>
              {decisions.length === 0 ? (
                <p className="text-sm text-slate-500">Belum ada.</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {decisions.map((decision) => (
                    <li key={decision.id} className="flex flex-wrap items-center gap-2">
                      <Badge
                        color={
                          decision.status === 'open'
                            ? 'amber'
                            : decision.resolution === 'approved'
                              ? 'green'
                              : 'gray'
                        }
                      >
                        {decision.status === 'open'
                          ? 'Menunggu'
                          : decision.resolution === 'approved'
                            ? 'Disetujui'
                            : decision.resolution === 'revised'
                              ? 'Direvisi'
                              : 'Dibatalkan'}
                      </Badge>
                      <span className="text-slate-800">
                        {PM_DECISION_KIND_LABELS[decision.kind]}: {decision.title}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(decision.resolvedAt ?? decision.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-900">Proses AI terakhir</h3>
              <ul className="space-y-1.5 text-sm">
                {jobs.map((job) => (
                  <li key={job.id} className="flex flex-wrap items-center gap-2">
                    <Badge
                      color={
                        job.status === 'succeeded'
                          ? 'green'
                          : job.status === 'failed'
                            ? 'red'
                            : job.status === 'cancelled'
                              ? 'gray'
                              : 'violet'
                      }
                    >
                      {job.status}
                    </Badge>
                    <span className="text-slate-800">
                      {PM_JOB_KIND_LABELS[job.kind]}
                      {job.taskId && ` ${tasks.find((task) => task.id === job.taskId)?.ref ?? ''}`}
                    </span>
                    <span className="text-xs text-slate-500">
                      {formatDateTime(job.finishedAt ?? job.createdAt)}
                    </span>
                    {job.errorMessage && (
                      <span className="block w-full text-xs text-red-600">{job.errorMessage}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirm === 'cancel'}
        title="Batalkan project ini?"
        message="Proses AI yang antre/berjalan dihentikan, tugas yang belum selesai dibatalkan, dan keputusan yang menunggu ditutup. Hasil yang sudah ada tetap tersimpan."
        confirmLabel="Batalkan project"
        loading={busy === 'cancel'}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void act('cancel', () => pmService.cancelProject(project.id));
        }}
      />
      <ConfirmDialog
        open={confirm === 'report'}
        title="Susun laporan akhir sekarang?"
        message={
          <>
            Masih ada {openTasks.length} tugas yang belum selesai (
            {openTasks.map((t) => t.ref).join(', ')}). Laporan akan menyebutkan bahwa buktinya belum
            lengkap. Lanjut?
          </>
        }
        confirmLabel="Ya, susun laporan"
        confirmVariant="primary"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void act('report', () => pmService.startReport(project.id));
        }}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title="Hapus project permanen?"
        message={
          <>
            <strong>{project.title}</strong> beserta charter, rencana, tugas, mandat, dan laporannya
            akan dihapus dan tidak bisa dikembalikan.
          </>
        }
        confirmLabel="Hapus permanen"
        loading={busy === 'delete'}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setBusy('delete');
          pmService
            .deleteProject(project.id)
            .then(() => {
              notifyPmHqChanged();
              navigate('/pm-hq/projects', { replace: true });
            })
            .catch((error: unknown) => {
              setActionError(errorMessage(error));
              setConfirm(null);
              setBusy(null);
            });
        }}
      />
    </>
  );
}
