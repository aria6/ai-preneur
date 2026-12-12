import {
  PM_ASSIGNEE_LABELS,
  PM_DEPARTMENT_INFO,
  PM_JOB_KIND_LABELS,
  PM_NOTE_MAX_LENGTH,
  PM_PROJECT_STATUS_LABELS,
  PM_TASK_STATUS_LABELS,
  type PmActiveJobDto,
  type PmDepartment,
  type PmMandateDto,
  type PmMandateProgress,
  type PmProjectStatus,
  type PmSuccessCriterion,
  type PmTaskDto,
  type PmTaskStatus,
} from '@ai-preneur/shared';
import { useState, type ReactNode } from 'react';

import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/feedback';
import { TextAreaField } from '../../components/ui/fields';

type BadgeColor = 'gray' | 'green' | 'red' | 'amber' | 'violet';

const PROJECT_STATUS_COLORS: Record<PmProjectStatus, BadgeColor> = {
  charter_drafting: 'violet',
  charter_review: 'amber',
  delegation_drafting: 'violet',
  delegation_review: 'amber',
  running: 'green',
  report_drafting: 'violet',
  report_review: 'amber',
  completed: 'gray',
  cancelled: 'red',
};

export function ProjectStatusBadge({ status }: { status: PmProjectStatus }) {
  return <Badge color={PROJECT_STATUS_COLORS[status]}>{PM_PROJECT_STATUS_LABELS[status]}</Badge>;
}

const TASK_STATUS_COLORS: Record<PmTaskStatus, BadgeColor> = {
  todo: 'gray',
  queued: 'violet',
  running: 'violet',
  review: 'amber',
  failed: 'red',
  waiting_department: 'gray',
  done: 'green',
  cancelled: 'gray',
};

export function TaskStatusBadge({
  status,
  progress = null,
}: {
  status: PmTaskStatus;
  /** The department's work has started: "Dikerjakan departemen" instead of "Menunggu". */
  progress?: PmMandateProgress | null;
}) {
  if (status === 'waiting_department' && progress)
    return <Badge color="violet">Dikerjakan departemen</Badge>;
  return <Badge color={TASK_STATUS_COLORS[status]}>{PM_TASK_STATUS_LABELS[status]}</Badge>;
}

/** The department's progress in one line ("Campaign berjalan · 3/20 tayang · …"). */
export function mandateProgressText(progress: PmMandateProgress): string {
  switch (progress.campaignStatus) {
    case 'strategy_drafting':
      return 'Menyusun strategi campaign';
    case 'strategy_review':
      return 'Strategi campaign menunggu persetujuan anda';
    case 'waiting_account':
      return 'Strategi disetujui, menunggu akun Instagram';
    case 'completed':
      return `Campaign selesai · ${progress.published}/${progress.total} tayang`;
    default:
      return [
        `Campaign berjalan · ${progress.published}/${progress.total} tayang`,
        progress.review > 0 ? `${progress.review} perlu ditinjau` : '',
        progress.issues > 0 ? `${progress.issues} perlu keputusan` : '',
      ]
        .filter(Boolean)
        .join(' · ');
  }
}

/** The progress of the department a task was delegated to. */
export function taskProgress(
  task: PmTaskDto,
  mandates: readonly PmMandateDto[],
): PmMandateProgress | null {
  if (task.assignee !== 'department' || !task.department) return null;
  return mandates.find((mandate) => mandate.department === task.department)?.progress ?? null;
}

export function executorLabel(task: Pick<PmTaskDto, 'assignee' | 'department'>): string {
  if (task.assignee === 'department' && task.department)
    return PM_DEPARTMENT_INFO[task.department].manager;
  if (task.assignee === 'hq') return 'HQ (AI)';
  return 'Manual (Anda)';
}

export const ASSIGNEE_OPTIONS = [
  { value: 'hq', label: PM_ASSIGNEE_LABELS.hq },
  { value: 'owner', label: PM_ASSIGNEE_LABELS.owner },
] as const;

export function DepartmentName({ department }: { department: PmDepartment }) {
  const info = PM_DEPARTMENT_INFO[department];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="font-medium text-slate-800">{info.label}</span>
      {!info.available && <Badge color="gray">{info.availabilityNote}</Badge>}
    </span>
  );
}

export function jobText(job: PmActiveJobDto): string {
  const what = PM_JOB_KIND_LABELS[job.kind];
  return job.status === 'running'
    ? `AI: ${what.charAt(0).toLowerCase()}${what.slice(1)}…`
    : `${what} — antrean ke-${job.queuePosition}`;
}

export const dayLabel = (day: number | null) => (day ? `Hari ke-${day}` : '—');

export function SuccessCriteriaList({ criteria }: { criteria: PmSuccessCriterion[] }) {
  if (criteria.length === 0)
    return <p className="text-sm text-slate-500">Tidak ada ukuran angka untuk sasaran ini.</p>;
  return (
    <ul className="space-y-2">
      {criteria.map((item, index) => (
        <li key={index} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <span className="font-medium text-slate-800">{item.metric}</span>
          {item.target && <span className="text-slate-600"> — target: {item.target}</span>}
          {item.howMeasured && (
            <span className="block text-xs text-slate-500">Cara ukur: {item.howMeasured}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** "Minta revisi AI": a note box with its own submit. */
export function ReviseForm({
  onSubmit,
  onCancel,
  busy,
  hint = 'AI akan menyusun versi baru sesuai catatan ini. Versi sekarang tetap tersimpan di riwayat.',
}: {
  onSubmit: (note: string) => void;
  onCancel: () => void;
  busy: boolean;
  hint?: string;
}) {
  const [note, setNote] = useState('');
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <TextAreaField
        label="Catatan revisi"
        value={note}
        maxLength={PM_NOTE_MAX_LENGTH}
        rows={3}
        data-autofocus
        placeholder="Contoh: hitung juga versi beli grosir 50 kit"
        hint={hint}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
          Batal
        </Button>
        <Button
          size="sm"
          onClick={() => onSubmit(note.trim())}
          disabled={!note.trim()}
          loading={busy}
        >
          Kirim revisi
        </Button>
      </div>
    </div>
  );
}

/** Small label/value block used in the detail modals. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm whitespace-pre-line text-slate-800">{children}</dd>
    </div>
  );
}

export const VERSION_STATUS_TEXT = {
  pending: 'Menunggu review',
  approved: 'Disetujui',
  superseded: 'Diganti',
} as const;

/** Technical text meant for the executing AI: hidden behind a toggle. */
export function AiInstruction({
  text,
  label = 'Lihat instruksi untuk AI',
}: {
  text: string;
  label?: string;
}) {
  if (!text.trim()) return null;
  return (
    <details className="group text-sm">
      <summary className="cursor-pointer text-xs text-slate-500 select-none hover:text-slate-700">
        {label}
      </summary>
      <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs whitespace-pre-line text-slate-600">
        {text}
      </p>
    </details>
  );
}

/** A task explained for the owner: what, why, what comes out, and their steps. */
export function TaskExplainer({
  task,
}: {
  task: {
    summary: string;
    why: string;
    outcome: string;
    ownerSteps: string[];
    description: string;
  };
}) {
  const plain = task.summary || task.why || task.outcome || task.ownerSteps.length > 0;
  return (
    <div className="space-y-2.5 text-sm">
      {!plain && task.description && (
        // Older plans have no owner-facing text yet: show the instruction as is.
        <p className="whitespace-pre-line text-slate-700">{task.description}</p>
      )}
      {task.summary && (
        <p>
          <span className="block text-xs text-slate-500">Apa yang dikerjakan</span>
          <span className="text-slate-800">{task.summary}</span>
        </p>
      )}
      {task.why && (
        <p>
          <span className="block text-xs text-slate-500">Kenapa perlu</span>
          <span className="text-slate-700">{task.why}</span>
        </p>
      )}
      {task.outcome && (
        <p>
          <span className="block text-xs text-slate-500">Hasilnya nanti</span>
          <span className="text-slate-700">{task.outcome}</span>
        </p>
      )}
      {task.ownerSteps.length > 0 && (
        <div>
          <span className="block text-xs text-slate-500">Yang perlu anda lakukan</span>
          <ol className="mt-0.5 list-decimal space-y-0.5 pl-5 text-slate-800">
            {task.ownerSteps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </div>
      )}
      {plain && <AiInstruction text={task.description} />}
    </div>
  );
}

// ---- Project stages (list + inbox) ----------------------------------------------------

export const STEPS = ['Charter', 'Delegasi', 'Berjalan', 'Laporan', 'Selesai'] as const;

/** Index of the step a status belongs to. */
export const STEP_OF: Record<PmProjectStatus, number> = {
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

/** "Tahap 3 dari 5 · Berjalan", or "Dibatalkan". */
export function stageCaption(status: PmProjectStatus): string {
  const step = STEP_OF[status];
  return step < 0 ? 'Dibatalkan' : `Tahap ${step + 1} dari ${STEPS.length} · ${STEPS[step]}`;
}
