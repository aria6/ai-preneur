import {
  SM_CAMPAIGN_MAX_DAYS,
  SM_CONTENTS_MAX,
  SM_PILLARS_MAX,
  SM_TEMPLATE_INFO,
  SM_TEMPLATES,
  smStrategyContentSchema,
  type SmCalendarItem,
  type SmPillar,
  type SmStrategyContent,
  type SmStrategyDto,
  type SmTemplate,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge } from '../../../components/ui/feedback';
import { SelectField, TextAreaField, TextField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { VersionTabs } from '../../pm-hq/charter-panel';
import { AiInstruction, Field, ReviseForm, SuccessCriteriaList } from '../../pm-hq/pm-ui';
import { campaignDayDate, templateLabel } from './sm-ui';

const weekOf = (day: number) => Math.ceil(day / 7);

/** The calendar grouped per campaign week. */
export function CalendarList({
  contents,
  pillars,
  startDate,
}: {
  contents: SmCalendarItem[];
  pillars: SmPillar[];
  startDate: string;
}) {
  const pillarName = new Map(pillars.map((pillar) => [pillar.key, pillar.name]));
  const weeks = new Map<number, SmCalendarItem[]>();
  for (const item of contents) {
    const week = weekOf(item.day);
    weeks.set(week, [...(weeks.get(week) ?? []), item]);
  }
  return (
    <div className="space-y-4">
      {[...weeks.entries()].map(([week, items]) => (
        <div key={week}>
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Minggu {week} · {items.length} konten
          </p>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {items.map((item) => (
              <li key={item.ref} className="space-y-1 p-3 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">
                    {item.ref} · {campaignDayDate(startDate, item.day)}, {item.time} WIB
                  </span>
                  <Badge color="violet">{pillarName.get(item.pillar) ?? item.pillar}</Badge>
                  <Badge color="gray">{templateLabel(item.template)}</Badge>
                </p>
                <p className="font-medium text-slate-900">{item.title}</p>
                <p className="text-slate-600">{item.summary}</p>
                <AiInstruction text={item.brief} label="Lihat brief untuk Creator" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function StrategyView({
  content,
  startDate,
}: {
  content: SmStrategyContent;
  startDate: string;
}) {
  return (
    <dl className="space-y-5">
      <Field label="Arah campaign">{content.summary}</Field>
      <Field label="Target penonton">{content.audience}</Field>
      {content.research.length > 0 && (
        <Field label="Temuan riset">
          <ul className="list-disc space-y-1 pl-5">
            {content.research.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </Field>
      )}
      <div>
        <dt className="mb-1.5 text-xs text-slate-500">Pilar konten</dt>
        <dd className="grid gap-2 sm:grid-cols-2">
          {content.pillars.map((pillar) => (
            <div key={pillar.key} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <p className="font-medium text-slate-800">{pillar.name}</p>
              {pillar.description && <p className="text-slate-600">{pillar.description}</p>}
            </div>
          ))}
        </dd>
      </div>
      <Field label="Ritme posting">{content.cadence}</Field>
      <div>
        <dt className="mb-1.5 text-xs text-slate-500">Ukuran sukses campaign</dt>
        <dd>
          <SuccessCriteriaList criteria={content.kpis} />
        </dd>
      </div>
      <div>
        <dt className="mb-1.5 text-xs text-slate-500">
          Kalender konten ({content.contents.length} konten)
        </dt>
        <dd>
          <CalendarList
            contents={content.contents}
            pillars={content.pillars}
            startDate={startDate}
          />
        </dd>
      </div>
      {content.sources.length > 0 && (
        <Field label="Sumber riset">
          <ul className="space-y-0.5">
            {content.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary-700 hover:underline"
                >
                  {source.title}
                </a>
              </li>
            ))}
          </ul>
        </Field>
      )}
    </dl>
  );
}

type FormItem = SmCalendarItem & { uid: number };

function nextRef(items: FormItem[]): string {
  const used = new Set(items.map((item) => item.ref));
  for (let n = items.length + 1; ; n += 1) if (!used.has(`K${n}`)) return `K${n}`;
}

function slugKey(name: string, taken: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'pilar';
  let key = base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}-${n}`;
  return key;
}

/** Owner edits: only the human-facing text, schedule, pillar and video style. */
function StrategyForm({
  submitLabel,
  initial,
  startDate,
  busy,
  onSubmit,
  onCancel,
}: {
  initial: SmStrategyContent;
  startDate: string;
  busy: boolean;
  onSubmit: (content: SmStrategyContent) => void;
  onCancel: () => void;
  submitLabel: string;
}) {
  const [form, setForm] = useState(() => ({
    summary: initial.summary,
    audience: initial.audience,
    cadence: initial.cadence,
    pillars: initial.pillars,
    kpis: initial.kpis,
    contents: initial.contents.map((item, index) => ({ ...item, uid: index })),
  }));
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [openPillars, setOpenPillars] = useState<Set<string>>(() => new Set());
  const togglePillar = (key: string) =>
    setOpenPillars((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const setItem = (uid: number, patch: Partial<SmCalendarItem>) =>
    set({
      contents: form.contents.map((item) => (item.uid === uid ? { ...item, ...patch } : item)),
    });
  const toggle = (uid: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });

  const submit = () => {
    const parsed = smStrategyContentSchema.safeParse({
      ...initial,
      summary: form.summary,
      audience: form.audience,
      cadence: form.cadence,
      pillars: form.pillars,
      kpis: form.kpis.filter((kpi) => kpi.metric.trim()),
      contents: form.contents
        .map(({ uid: _uid, ...item }) => item)
        .toSorted((a, b) => a.day - b.day || a.time.localeCompare(b.time)),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where =
        issue?.path[0] === 'contents' && typeof issue.path[1] === 'number'
          ? `Konten ${form.contents[issue.path[1]]?.ref ?? ''}: `
          : '';
      setError(`${where}${issue?.message ?? 'Isian belum valid.'}`);
      return;
    }
    setError(null);
    onSubmit(parsed.data);
  };

  return (
    <div className="space-y-4">
      <TextAreaField
        label="Arah campaign"
        value={form.summary}
        rows={4}
        onChange={(e) => set({ summary: e.target.value })}
      />
      <TextAreaField
        label="Target penonton"
        value={form.audience}
        rows={2}
        onChange={(e) => set({ audience: e.target.value })}
      />
      <TextAreaField
        label="Ritme posting"
        value={form.cadence}
        rows={2}
        onChange={(e) => set({ cadence: e.target.value })}
      />

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">Pilar konten ({form.pillars.length})</p>
        {form.pillars.map((pillar, index) => {
          const isOpen = openPillars.has(pillar.key);
          const used = form.contents.filter((item) => item.pillar === pillar.key).length;
          const setPillar = (patch: Partial<SmPillar>) =>
            set({ pillars: form.pillars.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
          return (
            <div key={pillar.key} className="rounded-lg border border-slate-200">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 text-sm">
                  <span className="block text-xs text-slate-500">Dipakai {used} konten</span>
                  <span className="block truncate font-medium text-slate-900">
                    {pillar.name || '(nama pilar belum diisi)'}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={isOpen}
                    onClick={() => togglePillar(pillar.key)}
                  >
                    <Icon name={isOpen ? 'chevronUp' : 'edit'} className="size-4" />{' '}
                    {isOpen ? 'Tutup' : 'Ubah'}
                  </Button>
                  <Button
                    variant="dangerGhost"
                    size="sm"
                    aria-label={`Hapus pilar ${pillar.name}`}
                    disabled={form.pillars.length <= 1 || used > 0}
                    title={
                      used > 0 ? 'Pilar yang masih dipakai konten tidak bisa dihapus' : undefined
                    }
                    onClick={() => set({ pillars: form.pillars.filter((_, i) => i !== index) })}
                  >
                    <Icon name="trash" className="size-4" />
                  </Button>
                </span>
              </div>
              {isOpen && (
                <div className="space-y-2 border-t border-slate-100 p-3">
                  <TextField
                    label="Nama pilar"
                    value={pillar.name}
                    onChange={(e) => setPillar({ name: e.target.value })}
                  />
                  <TextAreaField
                    label="Isi pilar"
                    value={pillar.description}
                    rows={2}
                    onChange={(e) => setPillar({ description: e.target.value })}
                  />
                </div>
              )}
            </div>
          );
        })}
        {form.pillars.length < SM_PILLARS_MAX && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const key = slugKey('pilar baru', new Set(form.pillars.map((p) => p.key)));
              set({ pillars: [...form.pillars, { key, name: 'Pilar baru', description: '' }] });
              setOpenPillars((current) => new Set(current).add(key));
            }}
          >
            <Icon name="plus" className="size-4" /> Tambah pilar
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">
          Kalender konten ({form.contents.length})
        </p>
        {form.contents.map((item) => {
          const isOpen = open.has(item.uid);
          return (
            <div key={item.uid} className="rounded-lg border border-slate-200">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 text-sm">
                  <span className="block text-xs text-slate-500">
                    {item.ref} · {campaignDayDate(startDate, item.day)}, {item.time} WIB
                  </span>
                  <span className="block truncate font-medium text-slate-900">
                    {item.title || '(topik belum diisi)'}
                  </span>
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
                    aria-label={`Hapus ${item.ref}`}
                    disabled={form.contents.length <= 1}
                    onClick={() =>
                      set({ contents: form.contents.filter((other) => other.uid !== item.uid) })
                    }
                  >
                    <Icon name="trash" className="size-4" />
                  </Button>
                </span>
              </div>
              {isOpen && (
                <div className="space-y-2 border-t border-slate-100 p-3">
                  <div className="grid gap-2 sm:grid-cols-4">
                    <TextField
                      label="Hari ke-"
                      type="number"
                      min={1}
                      max={SM_CAMPAIGN_MAX_DAYS}
                      value={String(item.day)}
                      hint={campaignDayDate(startDate, item.day)}
                      onChange={(e) => setItem(item.uid, { day: Number(e.target.value) || 1 })}
                    />
                    <TextField
                      label="Jam (WIB)"
                      type="time"
                      value={item.time}
                      onChange={(e) => setItem(item.uid, { time: e.target.value })}
                    />
                    <SelectField
                      label="Pilar"
                      value={item.pillar}
                      onChange={(e) => setItem(item.uid, { pillar: e.target.value })}
                    >
                      {form.pillars.map((pillar) => (
                        <option key={pillar.key} value={pillar.key}>
                          {pillar.name}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      label="Susunan video"
                      value={item.template}
                      onChange={(e) =>
                        setItem(item.uid, { template: e.target.value as SmTemplate })
                      }
                    >
                      {SM_TEMPLATES.map((key) => (
                        <option key={key} value={key}>
                          {SM_TEMPLATE_INFO[key].label}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <TextField
                    label="Topik"
                    value={item.title}
                    onChange={(e) => setItem(item.uid, { title: e.target.value })}
                  />
                  <TextAreaField
                    label="Penonton dapat apa / kenapa konten ini"
                    value={item.summary}
                    rows={2}
                    onChange={(e) => setItem(item.uid, { summary: e.target.value })}
                  />
                </div>
              )}
            </div>
          );
        })}
        {form.contents.length < SM_CONTENTS_MAX && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const last = form.contents.at(-1);
              const uid = Math.max(-1, ...form.contents.map((item) => item.uid)) + 1;
              set({
                contents: [
                  ...form.contents,
                  {
                    uid,
                    ref: nextRef(form.contents),
                    day: Math.min(SM_CAMPAIGN_MAX_DAYS, (last?.day ?? 0) + 1),
                    time: last?.time ?? '19:00',
                    pillar: form.pillars[0]?.key ?? '',
                    title: '',
                    summary: '',
                    brief: '',
                    template: 'poin',
                  },
                ],
              });
              setOpen((current) => new Set(current).add(uid));
            }}
          >
            <Icon name="plus" className="size-4" /> Tambah konten
          </Button>
        )}
        <p className="text-xs text-slate-500">
          Topik yang anda ubah atau tambahkan menjadi pegangan utama Creator; brief AI lama dipakai
          hanya bila tidak bertentangan.
        </p>
      </div>

      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Batal
        </Button>
        <Button onClick={submit} loading={busy}>
          <Icon name="check" className="size-4" /> {submitLabel}
        </Button>
      </div>
    </div>
  );
}

/**
 * Strategy versions. `review`: actions on the pending version (approve / edit & approve /
 * revise). `amend`: the approved version can still be changed or revised (campaign waits
 * for its account, nothing produced yet).
 */
export function StrategyPanel({
  strategies,
  startDate,
  actions,
  busy,
  onApprove,
  onEdit,
  onRevise,
}: {
  strategies: SmStrategyDto[];
  startDate: string;
  actions: 'review' | 'amend' | null;
  busy: boolean;
  onApprove: (content?: SmStrategyContent) => void;
  onEdit: (content: SmStrategyContent) => void;
  onRevise: (note: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'revise'>('view');
  const selected = strategies.find((s) => s.id === selectedId) ?? strategies[0];
  if (!selected) return <p className="text-sm text-slate-500">Strategi belum disusun.</p>;
  const actionable =
    (actions === 'review' && selected.status === 'pending') ||
    (actions === 'amend' && selected.status === 'approved');
  const amend = actions === 'amend';

  return (
    <div className="space-y-4">
      <VersionTabs
        items={strategies}
        selectedId={selected.id}
        onSelect={(id) => {
          setSelectedId(id);
          setMode('view');
        }}
      />
      {selected.revisionNote && (
        <Alert variant="info">Menjawab catatan revisi: “{selected.revisionNote}”</Alert>
      )}
      {mode === 'edit' && actionable ? (
        <StrategyForm
          initial={selected.content}
          startDate={startDate}
          busy={busy}
          submitLabel={amend ? 'Simpan perubahan' : 'Simpan & setujui'}
          onSubmit={(content) => (amend ? onEdit(content) : onApprove(content))}
          onCancel={() => setMode('view')}
        />
      ) : (
        <StrategyView content={selected.content} startDate={startDate} />
      )}
      {actionable && mode === 'revise' && (
        <ReviseForm
          busy={busy}
          onSubmit={onRevise}
          onCancel={() => setMode('view')}
          hint={
            amend
              ? 'AI menyusun ulang strategi dan kalender sesuai catatan ini, lalu anda review lagi. Versi yang disetujui sekarang tetap tersimpan.'
              : 'AI menyusun ulang strategi dan kalender sesuai catatan ini. Versi sekarang tetap tersimpan.'
          }
        />
      )}
      {actionable && mode === 'view' && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          <Button variant="secondary" onClick={() => setMode('revise')} disabled={busy}>
            <Icon name="refresh" className="size-4" /> Minta revisi AI
          </Button>
          <Button
            variant={amend ? 'primary' : 'secondary'}
            onClick={() => setMode('edit')}
            disabled={busy}
          >
            <Icon name="edit" className="size-4" /> {amend ? 'Ubah' : 'Ubah lalu setujui'}
          </Button>
          {!amend && (
            <Button onClick={() => onApprove()} loading={busy}>
              <Icon name="check" className="size-4" /> Setujui
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
