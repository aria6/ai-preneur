import {
  pmCharterContentSchema,
  type PmCharterContent,
  type PmCharterDto,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert, Badge } from '../../components/ui/feedback';
import { TextAreaField, TextField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { formatDateTime } from '../../lib/format';
import { Field, ReviseForm, SuccessCriteriaList, VERSION_STATUS_TEXT } from './pm-ui';

export function CharterView({ content }: { content: PmCharterContent }) {
  return (
    <dl className="space-y-4">
      {content.hypothesis && <Field label="Hipotesis">{content.hypothesis}</Field>}
      <Field label="Lingkup">{content.scope}</Field>
      <Field label="Bentuk output akhir">{content.outputForm}</Field>
      <Field label="Durasi">{content.durationDays ? `${content.durationDays} hari` : '—'}</Field>
      <div>
        <dt className="mb-1.5 text-xs text-slate-500">Ukuran sukses</dt>
        <dd>
          <SuccessCriteriaList criteria={content.successCriteria} />
        </dd>
      </div>
      {content.assumptions.length > 0 && (
        <Field label="Asumsi">
          <ul className="list-disc space-y-0.5 pl-5">
            {content.assumptions.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </Field>
      )}
    </dl>
  );
}

function CharterForm({
  initial,
  busy,
  onSubmit,
  onCancel,
}: {
  initial: PmCharterContent;
  busy: boolean;
  onSubmit: (content: PmCharterContent) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(() => ({
    ...initial,
    // A local id per criterion so opening/deleting one never mixes them up.
    successCriteria: initial.successCriteria.map((item, index) => ({ ...item, uid: index })),
    durationText: initial.durationDays ? String(initial.durationDays) : '',
    assumptionsText: initial.assumptions.join('\n'),
  }));
  const [error, setError] = useState<string | null>(null);
  /** Criteria expanded for editing (the rest stay collapsed, like tasks in the plan). */
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const toggle = (uid: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const setCriterion = (
    index: number,
    patch: Partial<PmCharterContent['successCriteria'][number]>,
  ) =>
    set({
      successCriteria: form.successCriteria.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });

  const submit = () => {
    const parsed = pmCharterContentSchema.safeParse({
      hypothesis: form.hypothesis,
      scope: form.scope,
      outputForm: form.outputForm,
      durationDays: form.durationText.trim() ? Number(form.durationText) : null,
      successCriteria: form.successCriteria
        .filter((item) => item.metric.trim())
        .map(({ uid: _uid, ...item }) => item),
      assumptions: form.assumptionsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Isian belum valid.');
      return;
    }
    setError(null);
    onSubmit(parsed.data);
  };

  return (
    <div className="space-y-4">
      <TextAreaField
        label="Hipotesis (kosongkan jika sasaran bukan validasi)"
        value={form.hypothesis}
        onChange={(e) => set({ hypothesis: e.target.value })}
        rows={2}
      />
      <TextAreaField
        label="Lingkup"
        value={form.scope}
        onChange={(e) => set({ scope: e.target.value })}
        rows={3}
      />
      <TextAreaField
        label="Bentuk output akhir"
        value={form.outputForm}
        onChange={(e) => set({ outputForm: e.target.value })}
        rows={2}
      />
      <TextField
        label="Durasi (hari)"
        type="number"
        min={1}
        max={365}
        value={form.durationText}
        onChange={(e) => set({ durationText: e.target.value })}
      />
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">Ukuran sukses</p>
        {form.successCriteria.map((item, index) => {
          const isOpen = open.has(item.uid);
          return (
            <div key={item.uid} className="rounded-lg border border-slate-200">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-medium text-slate-900">
                    {item.metric || '(belum diisi)'}
                  </span>
                  {item.target && (
                    <span className="block truncate text-xs text-slate-500">
                      Target: {item.target}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={isOpen}
                    onClick={() => toggle(item.uid)}
                  >
                    <Icon name={isOpen ? 'chevronUp' : 'edit'} className="size-4" />{' '}
                    {isOpen ? 'Tutup' : 'Ubah'}
                  </Button>
                  <Button
                    variant="dangerGhost"
                    size="sm"
                    aria-label={`Hapus ${item.metric || 'ukuran'}`}
                    onClick={() =>
                      set({ successCriteria: form.successCriteria.filter((_, i) => i !== index) })
                    }
                  >
                    <Icon name="trash" className="size-4" />
                  </Button>
                </span>
              </div>
              {isOpen && (
                <div className="space-y-2 border-t border-slate-100 p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <TextField
                      label="Ukuran"
                      value={item.metric}
                      onChange={(e) => setCriterion(index, { metric: e.target.value })}
                    />
                    <TextField
                      label="Target"
                      value={item.target}
                      onChange={(e) => setCriterion(index, { target: e.target.value })}
                    />
                  </div>
                  <TextField
                    label="Cara mengukur"
                    value={item.howMeasured}
                    onChange={(e) => setCriterion(index, { howMeasured: e.target.value })}
                  />
                </div>
              )}
            </div>
          );
        })}
        {form.successCriteria.length < 10 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const uid = Math.max(-1, ...form.successCriteria.map((c) => c.uid)) + 1;
              set({
                successCriteria: [
                  ...form.successCriteria,
                  { metric: '', target: '', howMeasured: '', uid },
                ],
              });
              setOpen((current) => new Set(current).add(uid));
            }}
          >
            <Icon name="plus" className="size-4" /> Tambah ukuran
          </Button>
        )}
      </div>
      <TextAreaField
        label="Asumsi (satu per baris)"
        value={form.assumptionsText}
        onChange={(e) => set({ assumptionsText: e.target.value })}
        rows={3}
      />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Batal
        </Button>
        <Button onClick={submit} loading={busy}>
          <Icon name="check" className="size-4" /> Simpan & setujui
        </Button>
      </div>
    </div>
  );
}

/** Charter versions, with review actions on the pending one. */
export function CharterPanel({
  charters,
  canReview,
  busy,
  onApprove,
  onRevise,
}: {
  charters: PmCharterDto[];
  /** Project is in "Review charter" and the user may manage it. */
  canReview: boolean;
  busy: boolean;
  onApprove: (content?: PmCharterContent) => void;
  onRevise: (note: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'revise'>('view');
  const selected = charters.find((c) => c.id === selectedId) ?? charters[0];
  if (!selected) return <p className="text-sm text-slate-500">Charter belum disusun.</p>;
  const reviewable = canReview && selected.status === 'pending';

  return (
    <div className="space-y-4">
      <VersionTabs
        items={charters}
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
        <CharterForm
          initial={selected.content}
          busy={busy}
          onSubmit={(content) => onApprove(content)}
          onCancel={() => setMode('view')}
        />
      ) : (
        <CharterView content={selected.content} />
      )}
      {reviewable && mode === 'revise' && (
        <ReviseForm busy={busy} onSubmit={onRevise} onCancel={() => setMode('view')} />
      )}
      {reviewable && mode === 'view' && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          <Button variant="secondary" onClick={() => setMode('revise')} disabled={busy}>
            <Icon name="refresh" className="size-4" /> Minta revisi AI
          </Button>
          <Button variant="secondary" onClick={() => setMode('edit')} disabled={busy}>
            <Icon name="edit" className="size-4" /> Edit lalu setujui
          </Button>
          <Button onClick={() => onApprove()} loading={busy}>
            <Icon name="check" className="size-4" /> Setujui
          </Button>
        </div>
      )}
    </div>
  );
}

/** Version picker shared by charter, delegation plan and report. */
export function VersionTabs({
  items,
  selectedId,
  onSelect,
}: {
  items: {
    id: string;
    version: number;
    status: keyof typeof VERSION_STATUS_TEXT;
    source: 'ai' | 'edited';
    createdAt: string;
  }[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  if (items.length <= 1) {
    const only = items[0];
    return only ? <VersionMeta item={only} /> : null;
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Versi">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === selectedId}
            onClick={() => onSelect(item.id)}
            className={
              'rounded-md px-2.5 py-1 text-xs font-medium ' +
              (item.id === selectedId
                ? 'bg-primary-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200')
            }
          >
            v{item.version}
          </button>
        ))}
      </div>
      <VersionMeta item={items.find((item) => item.id === selectedId)!} />
    </div>
  );
}

function VersionMeta({
  item,
}: {
  item: {
    version: number;
    status: keyof typeof VERSION_STATUS_TEXT;
    source: 'ai' | 'edited';
    createdAt: string;
  };
}) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <span>
        Versi {item.version} · {formatDateTime(item.createdAt)}
      </span>
      <Badge
        color={item.status === 'pending' ? 'amber' : item.status === 'approved' ? 'green' : 'gray'}
      >
        {VERSION_STATUS_TEXT[item.status]}
      </Badge>
      {item.source === 'edited' && <Badge color="violet">Diedit owner</Badge>}
    </p>
  );
}
