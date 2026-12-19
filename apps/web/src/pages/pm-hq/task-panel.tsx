import {
  PM_DEPARTMENT_INFO,
  PM_NOTE_MAX_LENGTH,
  type PmMandateProgress,
  type PmTaskDto,
} from '@ai-preneur/shared';
import { useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge } from '../../components/ui/feedback';
import { TextAreaField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { Markdown } from '../../components/ui/Markdown';
import { Spinner } from '../../components/ui/Spinner';
import { formatDateTime } from '../../lib/format';
import {
  dayLabel,
  executorLabel,
  mandateProgressText,
  ReviseForm,
  TaskExplainer,
  TaskStatusBadge,
} from './pm-ui';

export interface TaskActions {
  approve: () => void;
  revise: (note: string) => void;
  retry: () => void;
  cancel: () => void;
  updateOwner: (status: 'todo' | 'done' | 'cancelled', note: string) => void;
}

function TaskResults({ task }: { task: PmTaskDto }) {
  const [version, setVersion] = useState<number | null>(null);
  const results = task.results;
  const current = results.find((r) => r.version === version) ?? results.at(-1);
  if (!current) return null;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          {task.assignee === 'department' ? 'Laporan departemen' : 'Hasil HQ'}
        </h3>
        {results.length > 1 &&
          results.map((result) => (
            <button
              key={result.version}
              type="button"
              aria-pressed={result.version === current.version}
              onClick={() => setVersion(result.version)}
              className={
                'rounded-md px-2 py-0.5 text-xs font-medium ' +
                (result.version === current.version
                  ? 'bg-primary-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200')
              }
            >
              v{result.version}
            </button>
          ))}
        <span className="text-xs text-slate-500">{formatDateTime(current.createdAt)}</span>
      </div>
      {current.revisionNote && (
        <Alert variant="info">Menjawab catatan revisi: “{current.revisionNote}”</Alert>
      )}
      <div className="rounded-lg bg-primary-50 px-3 py-2 text-sm text-primary-900">
        {current.summary}
      </div>
      <Markdown text={current.content} />
      {current.sources.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium text-slate-500">Sumber</p>
          <ul className="space-y-1 text-sm">
            {current.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary-700 hover:underline"
                >
                  {source.title} <Icon name="external" className="size-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function OwnerTaskForm({
  task,
  busy,
  canManage,
  actions,
}: {
  task: PmTaskDto;
  busy: boolean;
  canManage: boolean;
  actions: TaskActions;
}) {
  const [note, setNote] = useState(task.note);
  if (!canManage)
    return task.note ? <p className="text-sm whitespace-pre-line">{task.note}</p> : null;
  return (
    <div className="space-y-3">
      <TextAreaField
        label="Catatan / hasil (opsional, ikut dibaca AI untuk laporan akhir)"
        value={note}
        maxLength={PM_NOTE_MAX_LENGTH}
        rows={3}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex flex-wrap justify-end gap-2">
        {task.status === 'done' ? (
          <Button
            variant="secondary"
            onClick={() => actions.updateOwner('todo', note)}
            loading={busy}
          >
            Tandai belum selesai
          </Button>
        ) : (
          <>
            {task.status !== 'cancelled' && (
              <Button
                variant="dangerGhost"
                onClick={() => actions.updateOwner('cancelled', note)}
                disabled={busy}
              >
                Batalkan tugas
              </Button>
            )}
            {task.status === 'cancelled' && (
              <Button
                variant="secondary"
                onClick={() => actions.updateOwner('todo', note)}
                disabled={busy}
              >
                Aktifkan lagi
              </Button>
            )}
            <Button onClick={() => actions.updateOwner('done', note)} loading={busy}>
              <Icon name="check" className="size-4" /> Tandai selesai
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function TaskPanel({
  task,
  progress = null,
  projectId,
  canManage,
  projectRunning,
  busy,
  actions,
}: {
  task: PmTaskDto;
  /** The department's progress (Social Media: its campaign), when it has started. */
  progress?: PmMandateProgress | null;
  projectId: string;
  canManage: boolean;
  /** Changes are only possible while the project is "Berjalan". */
  projectRunning: boolean;
  busy: boolean;
  actions: TaskActions;
}) {
  const [revising, setRevising] = useState(false);
  const can = canManage && projectRunning;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <TaskStatusBadge status={task.status} progress={progress} />
        <Badge color="gray">{executorLabel(task)}</Badge>
        <span className="text-slate-500">
          Target: {dayLabel(task.dueDay)}
          {task.dependsOn.length > 0 && ` · Setelah ${task.dependsOn.join(', ')}`}
        </span>
      </div>
      <TaskExplainer task={task} />

      {task.assignee === 'hq' && (task.status === 'queued' || task.status === 'running') && (
        <div className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-800">
          <Spinner className="size-4" />
          {task.status === 'running'
            ? 'AI sedang mengerjakan tugas ini (biasanya 2–10 menit).'
            : 'Menunggu giliran AI.'}
        </div>
      )}
      {task.instructionStale && task.status !== 'cancelled' && (
        <Alert variant="info">
          AI sedang menyesuaikan instruksi tugas ini dengan perubahan anda. Tugas mulai setelah itu
          selesai.
        </Alert>
      )}
      {task.assignee === 'hq' &&
        task.status === 'todo' &&
        !task.instructionStale &&
        task.dependsOn.length > 0 && (
          <Alert variant="info">Mulai otomatis setelah {task.dependsOn.join(', ')} selesai.</Alert>
        )}
      {task.status === 'failed' && (
        <Alert>
          Gagal: {task.errorMessage ?? 'tidak diketahui'}
          {can && (
            <div className="mt-2">
              <Button size="sm" variant="secondary" onClick={actions.retry} loading={busy}>
                <Icon name="refresh" className="size-4" /> Coba lagi
              </Button>
            </div>
          )}
        </Alert>
      )}
      {task.assignee === 'department' &&
        task.department &&
        task.status === 'waiting_department' &&
        progress && (
          <Alert variant="info">
            <p className="font-medium">{mandateProgressText(progress)}</p>
            <p className="mt-1">
              Dikerjakan {PM_DEPARTMENT_INFO[task.department].manager}. Task ini selesai otomatis
              saat departemen mengirim laporan akhirnya ke HQ (sehari setelah konten terakhir
              tayang).
            </p>
            {task.department === 'social_media' && (
              <Link
                to={`/social/manager/${projectId}`}
                className="mt-2 inline-flex items-center gap-1 font-medium text-primary-700 hover:underline"
              >
                Buka campaign <Icon name="external" className="size-3.5" />
              </Link>
            )}
          </Alert>
        )}
      {task.assignee === 'department' &&
        task.department &&
        task.status === 'waiting_department' &&
        !progress &&
        task.department === 'business_development' && (
          <Alert variant="info">
            <p>
              Dikerjakan {PM_DEPARTMENT_INFO[task.department].manager}: business case disusun tahap
              demi tahap dan anda review di sana. Task ini selesai otomatis saat kesimpulannya anda
              setujui.
            </p>
            <Link
              to={`/bd/manager/${projectId}`}
              className="mt-2 inline-flex items-center gap-1 font-medium text-primary-700 hover:underline"
            >
              Buka business case <Icon name="external" className="size-3.5" />
            </Link>
          </Alert>
        )}
      {task.assignee === 'department' &&
        task.department &&
        task.status === 'waiting_department' &&
        !progress &&
        !PM_DEPARTMENT_INFO[task.department].available && (
          <Alert variant="info">
            Mandat sudah dikirim ke {PM_DEPARTMENT_INFO[task.department].manager}. Departemen ini{' '}
            {PM_DEPARTMENT_INFO[task.department].availabilityNote.toLowerCase()}, jadi task menunggu
            sampai departemennya tersedia.
          </Alert>
        )}

      {(task.assignee === 'hq' ||
        (task.department === 'business_development' && task.results.length > 0)) && (
        <TaskResults task={task} />
      )}
      {task.assignee === 'owner' && (
        <OwnerTaskForm task={task} busy={busy} canManage={can} actions={actions} />
      )}

      {can && task.assignee === 'hq' && task.status === 'review' && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          {revising ? (
            <ReviseForm busy={busy} onSubmit={actions.revise} onCancel={() => setRevising(false)} />
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setRevising(true)} disabled={busy}>
                <Icon name="refresh" className="size-4" /> Minta revisi
              </Button>
              <Button onClick={actions.approve} loading={busy}>
                <Icon name="check" className="size-4" /> Terima hasil
              </Button>
            </div>
          )}
        </div>
      )}
      {can &&
        task.assignee !== 'owner' &&
        task.status !== 'done' &&
        task.status !== 'cancelled' && (
          <div className="flex justify-end">
            <Button variant="dangerGhost" size="sm" onClick={actions.cancel} disabled={busy}>
              Batalkan tugas
            </Button>
          </div>
        )}
    </div>
  );
}
