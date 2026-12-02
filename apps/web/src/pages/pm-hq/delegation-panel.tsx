import {
  PM_DEPARTMENT_INFO,
  PM_DEPARTMENTS,
  pmDelegationContentSchema,
  pmDelegationProblems,
  type PmDelegationContent,
  type PmDelegationPlanDto,
  type PmDepartment,
  type PmMandateDraft,
  type PmPlanTask,
} from '@ai-preneur/shared';
import { useState, type ReactNode } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/feedback';
import { SelectField, TextAreaField, TextField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { VersionTabs } from './charter-panel';
import {
  AiInstruction,
  ASSIGNEE_OPTIONS,
  dayLabel,
  DepartmentName,
  executorLabel,
  ReviseForm,
  TaskExplainer,
} from './pm-ui';

export function DelegationView({ content }: { content: PmDelegationContent }) {
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Departemen yang dilibatkan</h3>
        {content.departments.length === 0 ? (
          <p className="text-sm text-slate-500">
            Tidak ada — semua dikerjakan HQ dan/atau manual oleh anda.
          </p>
        ) : (
          <ul className="space-y-2">
            {content.departments.map((dep) => (
              <li key={dep.key} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <DepartmentName department={dep.key} />
                {dep.reason && <p className="mt-0.5 text-slate-600">{dep.reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Pembagian tugas</h3>
        <ul className="space-y-2">
          {content.tasks.map((task) => (
            <li key={task.ref} className="rounded-lg border border-slate-200 p-3">
              <p className="font-medium text-slate-900">
                {task.ref} · {task.title}
              </p>
              <p className="mb-2 text-xs text-slate-500">
                {executorLabel(task)} · {dayLabel(task.dueDay)}
                {task.dependsOn.length > 0 && ` · setelah ${task.dependsOn.join(', ')} selesai`}
              </p>
              <TaskExplainer task={task} />
            </li>
          ))}
        </ul>
      </section>

      {content.mandates.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Draf mandat</h3>
          <div className="space-y-3">
            {content.mandates.map((mandate) => (
              <MandateCard key={mandate.department} mandate={mandate} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function MandateCard({ mandate, footer }: { mandate: PmMandateDraft; footer?: ReactNode }) {
  const info = PM_DEPARTMENT_INFO[mandate.department];
  return (
    <div className="rounded-lg border border-slate-200 p-3 text-sm">
      <p className="text-xs text-slate-500">Untuk {info.manager}</p>
      <DepartmentName department={mandate.department} />
      {mandate.summary ? (
        <p className="mt-2 whitespace-pre-line text-slate-800">{mandate.summary}</p>
      ) : (
        <p className="mt-2 whitespace-pre-line text-slate-700">{mandate.scope}</p>
      )}
      {mandate.deliverables.length > 0 && (
        <>
          <p className="mt-2 text-xs text-slate-500">Deliverable</p>
          <ul className="list-disc pl-5 text-slate-700">
            {mandate.deliverables.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </>
      )}
      {mandate.successCriteria.length > 0 && (
        <>
          <p className="mt-2 text-xs text-slate-500">Ukuran sukses</p>
          <ul className="list-disc pl-5 text-slate-700">
            {mandate.successCriteria.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-2 text-xs text-slate-500">Deadline: {dayLabel(mandate.deadlineDay)}</p>
      {mandate.summary && (
        <div className="mt-2">
          <AiInstruction text={mandate.scope} label={`Lihat instruksi untuk ${info.manager}`} />
        </div>
      )}
      {footer}
    </div>
  );
}

// ---- Edit form -----------------------------------------------------------------------

interface FormState {
  reasons: Partial<Record<PmDepartment, string>>;
  selected: PmDepartment[];
  tasks: (Omit<PmPlanTask, 'dueDay' | 'ownerSteps'> & { dueText: string; stepsText: string })[];
  mandates: Partial<
    Record<
      PmDepartment,
      { summary: string; scope: string; deliverables: string; criteria: string; deadline: string }
    >
  >;
}

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
const toNumber = (text: string) => (text.trim() ? Number(text) : null);

function toForm(content: PmDelegationContent): FormState {
  return {
    reasons: Object.fromEntries(content.departments.map((d) => [d.key, d.reason])),
    selected: content.departments.map((d) => d.key),
    tasks: content.tasks.map(({ dueDay, ownerSteps, ...task }) => ({
      ...task,
      dueText: dueDay ? String(dueDay) : '',
      stepsText: ownerSteps.join('\n'),
    })),
    mandates: Object.fromEntries(
      content.mandates.map((m) => [
        m.department,
        {
          summary: m.summary,
          scope: m.scope,
          deliverables: m.deliverables.join('\n'),
          criteria: m.successCriteria.join('\n'),
          deadline: m.deadlineDay ? String(m.deadlineDay) : '',
        },
      ]),
    ),
  };
}

function fromForm(form: FormState): PmDelegationContent {
  return {
    departments: form.selected.map((key) => ({ key, reason: form.reasons[key] ?? '' })),
    tasks: form.tasks.map(({ dueText, stepsText, ...task }) => ({
      ...task,
      department: task.assignee === 'department' ? task.department : null,
      ownerSteps: task.assignee === 'owner' ? lines(stepsText) : [],
      dueDay: toNumber(dueText),
    })),
    mandates: form.selected.map((key) => {
      const m = form.mandates[key];
      return {
        department: key,
        summary: m?.summary ?? '',
        scope: m?.scope ?? '',
        deliverables: lines(m?.deliverables ?? ''),
        successCriteria: lines(m?.criteria ?? ''),
        deadlineDay: toNumber(m?.deadline ?? ''),
      };
    }),
  };
}

function nextRef(tasks: { ref: string }[]): string {
  const max = Math.max(0, ...tasks.map((task) => Number(task.ref.slice(1)) || 0));
  return `T${max + 1}`;
}

function DelegationForm({
  initial,
  busy,
  onSubmit,
  onCancel,
}: {
  initial: PmDelegationContent;
  busy: boolean;
  onSubmit: (content: PmDelegationContent) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(() => toForm(initial));
  const [error, setError] = useState<string | null>(null);
  /** Tasks/mandates expanded for editing (the rest stay collapsed). */
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleDepartment = (key: PmDepartment, on: boolean) =>
    setForm((current) => ({
      ...current,
      selected: on ? [...current.selected, key] : current.selected.filter((k) => k !== key),
      mandates: on
        ? {
            ...current.mandates,
            [key]: current.mandates[key] ?? {
              summary: '',
              scope: '',
              deliverables: '',
              criteria: '',
              deadline: '',
            },
          }
        : current.mandates,
    }));

  const setTask = (index: number, patch: Partial<FormState['tasks'][number]>) =>
    setForm((current) => ({
      ...current,
      tasks: current.tasks.map((task, i) => (i === index ? { ...task, ...patch } : task)),
    }));

  const removeTask = (index: number) =>
    setForm((current) => {
      const ref = current.tasks[index]?.ref;
      return {
        ...current,
        tasks: current.tasks
          .filter((_, i) => i !== index)
          .map((task) => ({ ...task, dependsOn: task.dependsOn.filter((dep) => dep !== ref) })),
      };
    });

  const setMandate = (
    key: PmDepartment,
    patch: Partial<NonNullable<FormState['mandates'][PmDepartment]>>,
  ) =>
    setForm((current) => ({
      ...current,
      mandates: {
        ...current.mandates,
        [key]: {
          ...(current.mandates[key] ?? {
            summary: '',
            scope: '',
            deliverables: '',
            criteria: '',
            deadline: '',
          }),
          ...patch,
        },
      },
    }));

  const submit = () => {
    const content = fromForm(form);
    const problem = pmDelegationProblems(content)[0];
    if (problem) {
      setError(problem.message);
      return;
    }
    const parsed = pmDelegationContentSchema.safeParse(content);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Isian belum valid.');
      return;
    }
    setError(null);
    onSubmit(parsed.data);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Departemen</h3>
        <p className="text-xs text-slate-500">
          Saat ini belum ada departemen yang bisa mengeksekusi; mandatnya akan menunggu sampai
          departemen tersedia.
        </p>
        <div className="space-y-2">
          {PM_DEPARTMENTS.map((key) => {
            const checked = form.selected.includes(key);
            return (
              <div key={key} className="rounded-lg border border-slate-200 p-3">
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={checked}
                    onChange={(e) => toggleDepartment(key, e.target.checked)}
                  />
                  <span>
                    <DepartmentName department={key} />
                    <span className="block text-xs text-slate-500">
                      {PM_DEPARTMENT_INFO[key].description}
                    </span>
                    {form.reasons[key] && (
                      <span className="mt-1 block text-xs text-slate-600">
                        Alasan AI: {form.reasons[key]}
                      </span>
                    )}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Tugas</h3>
        <p className="text-xs text-slate-500">
          Klik “Ubah” di task yang mau diganti. Instruksi untuk AI pelaksana disesuaikan otomatis
          dengan perubahan anda setelah disetujui.
        </p>
        {form.tasks.map((task, index) => {
          const isOpen = open.has(task.ref);
          return (
            <div key={task.ref} className="rounded-lg border border-slate-200">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-medium text-slate-900">
                    {task.ref} · {task.title || '(tanpa judul)'}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {executorLabel(task)} · {dayLabel(toNumber(task.dueText))}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={isOpen}
                    onClick={() => toggle(task.ref)}
                  >
                    <Icon name={isOpen ? 'chevronUp' : 'edit'} className="size-4" />{' '}
                    {isOpen ? 'Tutup' : 'Ubah'}
                  </Button>
                  <Button
                    variant="dangerGhost"
                    size="sm"
                    onClick={() => removeTask(index)}
                    disabled={form.tasks.length <= 1}
                    aria-label={`Hapus ${task.ref}`}
                  >
                    <Icon name="trash" className="size-4" />
                  </Button>
                </span>
              </div>
              {isOpen && (
                <div className="space-y-2 border-t border-slate-100 p-3">
                  <TextField
                    label="Judul"
                    value={task.title}
                    onChange={(e) => setTask(index, { title: e.target.value })}
                  />
                  <TextAreaField
                    label="Apa yang dikerjakan"
                    value={task.summary}
                    rows={2}
                    onChange={(e) => setTask(index, { summary: e.target.value })}
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <TextAreaField
                      label="Kenapa perlu"
                      value={task.why}
                      rows={2}
                      onChange={(e) => setTask(index, { why: e.target.value })}
                    />
                    <TextAreaField
                      label="Hasilnya nanti"
                      value={task.outcome}
                      rows={2}
                      onChange={(e) => setTask(index, { outcome: e.target.value })}
                    />
                  </div>
                  {task.assignee === 'owner' && (
                    <TextAreaField
                      label="Yang perlu anda lakukan (satu langkah per baris)"
                      value={task.stepsText}
                      rows={3}
                      onChange={(e) => setTask(index, { stepsText: e.target.value })}
                    />
                  )}
                  <div className="grid gap-2 sm:grid-cols-3">
                    <SelectField
                      label="Pelaksana"
                      value={
                        task.assignee === 'department'
                          ? `dept:${task.department ?? ''}`
                          : task.assignee
                      }
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value.startsWith('dept:'))
                          setTask(index, {
                            assignee: 'department',
                            department: value.slice(5) as PmDepartment,
                          });
                        else
                          setTask(index, { assignee: value as 'hq' | 'owner', department: null });
                      }}
                    >
                      {ASSIGNEE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                      {form.selected.map((key) => (
                        <option key={key} value={`dept:${key}`}>
                          {PM_DEPARTMENT_INFO[key].label}
                        </option>
                      ))}
                      {task.assignee === 'department' &&
                        task.department &&
                        !form.selected.includes(task.department) && (
                          <option value={`dept:${task.department}`}>
                            {PM_DEPARTMENT_INFO[task.department].label} (tidak dipilih)
                          </option>
                        )}
                    </SelectField>
                    <TextField
                      label="Setelah tugas (mis. T1, T2)"
                      value={task.dependsOn.join(', ')}
                      onChange={(e) =>
                        setTask(index, {
                          dependsOn: e.target.value
                            .split(/[,\s]+/)
                            .map((ref) => ref.trim().toUpperCase())
                            .filter(Boolean),
                        })
                      }
                    />
                    <TextField
                      label="Target hari ke-"
                      type="number"
                      min={1}
                      max={365}
                      value={task.dueText}
                      onChange={(e) => setTask(index, { dueText: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {form.tasks.length < 30 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const ref = nextRef(form.tasks);
              setForm((current) => ({
                ...current,
                tasks: [
                  ...current.tasks,
                  {
                    ref,
                    title: '',
                    summary: '',
                    why: '',
                    outcome: '',
                    description: '',
                    assignee: 'owner',
                    department: null,
                    dependsOn: [],
                    dueText: '',
                    stepsText: '',
                  },
                ],
              }));
              setOpen((current) => new Set(current).add(ref));
            }}
          >
            <Icon name="plus" className="size-4" /> Tambah tugas
          </Button>
        )}
      </section>

      {form.selected.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Mandat per departemen</h3>
          {form.selected.map((key) => {
            const m = form.mandates[key];
            const openKey = `mandate:${key}`;
            const isOpen = open.has(openKey) || !(m?.summary || m?.scope);
            return (
              <div key={key} className="rounded-lg border border-slate-200">
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 text-sm">
                    <DepartmentName department={key} />
                    {!isOpen && m?.summary && (
                      <span className="block truncate text-xs text-slate-500">{m.summary}</span>
                    )}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={isOpen}
                    onClick={() => toggle(openKey)}
                  >
                    <Icon name={isOpen ? 'chevronUp' : 'edit'} className="size-4" />{' '}
                    {isOpen ? 'Tutup' : 'Ubah'}
                  </Button>
                </div>
                {isOpen && (
                  <div className="space-y-2 border-t border-slate-100 p-3">
                    <TextAreaField
                      label="Apa yang diminta dari departemen ini"
                      rows={2}
                      value={m?.summary ?? ''}
                      onChange={(e) => setMandate(key, { summary: e.target.value })}
                    />
                    <TextAreaField
                      label="Deliverable (satu per baris)"
                      rows={2}
                      value={m?.deliverables ?? ''}
                      onChange={(e) => setMandate(key, { deliverables: e.target.value })}
                    />
                    <TextAreaField
                      label="Ukuran sukses (satu per baris)"
                      rows={2}
                      value={m?.criteria ?? ''}
                      onChange={(e) => setMandate(key, { criteria: e.target.value })}
                    />
                    <TextField
                      label="Deadline hari ke-"
                      type="number"
                      min={1}
                      max={365}
                      value={m?.deadline ?? ''}
                      onChange={(e) => setMandate(key, { deadline: e.target.value })}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Batal
        </Button>
        <Button onClick={submit} loading={busy}>
          <Icon name="check" className="size-4" /> Simpan, setujui & kirim mandat
        </Button>
      </div>
    </div>
  );
}

/** Delegation plan versions, with review actions on the pending one. */
export function DelegationPanel({
  plans,
  canReview,
  busy,
  onApprove,
  onRevise,
}: {
  plans: PmDelegationPlanDto[];
  canReview: boolean;
  busy: boolean;
  onApprove: (content?: PmDelegationContent) => void;
  onRevise: (note: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'revise'>('view');
  const selected = plans.find((p) => p.id === selectedId) ?? plans[0];
  if (!selected) return <p className="text-sm text-slate-500">Rencana delegasi belum disusun.</p>;
  const reviewable = canReview && selected.status === 'pending';

  return (
    <div className="space-y-4">
      <VersionTabs
        items={plans}
        selectedId={selected.id}
        onSelect={(id) => {
          setSelectedId(id);
          setMode('view');
        }}
      />
      {selected.revisionNote && (
        <Alert variant="info">Menjawab catatan revisi: “{selected.revisionNote}”</Alert>
      )}
      {mode === 'edit' ? (
        <DelegationForm
          initial={selected.content}
          busy={busy}
          onSubmit={(content) => onApprove(content)}
          onCancel={() => setMode('view')}
        />
      ) : (
        <DelegationView content={selected.content} />
      )}
      {reviewable && mode === 'revise' && (
        <ReviseForm busy={busy} onSubmit={onRevise} onCancel={() => setMode('view')} />
      )}
      {reviewable && mode === 'view' && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">
            Menyetujui = mandat dikirim ke departemen, task HQ mulai dikerjakan AI, dan task manual
            muncul di daftar task.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setMode('revise')} disabled={busy}>
              <Icon name="refresh" className="size-4" /> Minta revisi AI
            </Button>
            <Button variant="secondary" onClick={() => setMode('edit')} disabled={busy}>
              <Icon name="edit" className="size-4" /> Ubah lalu setujui
            </Button>
            <Button onClick={() => onApprove()} loading={busy}>
              <Icon name="check" className="size-4" /> Setujui & kirim mandat
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
