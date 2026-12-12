/**
 * One content piece of a running campaign: its video and script, and what the owner can
 * do now (approve, edit the script, ask for a revision, reschedule, cancel).
 */
import {
  SM_CONTENT_STATUS_LABELS,
  SM_REVIEW_DEADLINE_MINUTES,
  SM_TEMPLATE_INFO,
  SM_TEMPLATES,
  type SmContentDto,
  type SmContentStatus,
  type SmMandateDetailResponse,
  type SmVideoRecipe,
  type SmVideoSegment,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge } from '../../../components/ui/feedback';
import { SelectField, TextAreaField, TextField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import * as smService from '../../../services/pm-social.service';

type BadgeColor = 'gray' | 'green' | 'red' | 'amber' | 'violet';

export const CONTENT_STATUS_COLORS: Record<SmContentStatus, BadgeColor> = {
  planned: 'gray',
  scripting: 'violet',
  rendering: 'violet',
  review: 'amber',
  approved: 'green',
  publishing: 'violet',
  published: 'green',
  postponed: 'red',
  failed: 'red',
  cancelled: 'gray',
};

export function ContentStatusBadge({ status }: { status: SmContentStatus }) {
  return <Badge color={CONTENT_STATUS_COLORS[status]}>{SM_CONTENT_STATUS_LABELS[status]}</Badge>;
}

const whenFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});
export const formatWhen = (iso: string) => `${whenFormatter.format(new Date(iso))} WIB`;

/** ISO time → "YYYY-MM-DDTHH:MM" in WIB, for <input type="datetime-local">. */
const toLocalInput = (iso: string) =>
  new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
const fromLocalInput = (value: string) => `${value}:00+07:00`;

const tagsText = (tags: string[]) => tags.map((tag) => `#${tag}`).join(' ');
const parseTags = (text: string) =>
  text
    .split(/[\s,]+/)
    .map((tag) => tag.replace(/^#/, '').trim())
    .filter(Boolean);

type Mode = 'view' | 'edit' | 'revise' | 'reschedule';
type Act = (key: string, action: () => Promise<SmMandateDetailResponse>) => Promise<boolean>;

function SegmentFields({
  label,
  value,
  onChange,
  onRemove,
}: {
  label: string;
  value: SmVideoSegment;
  onChange: (next: SmVideoSegment) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        {onRemove && (
          <button
            type="button"
            className="text-xs font-medium text-red-600 hover:underline"
            onClick={onRemove}
          >
            Hapus
          </button>
        )}
      </div>
      <TextField
        label="Judul kecil (opsional)"
        value={value.heading}
        maxLength={60}
        onChange={(event) => onChange({ ...value, heading: event.target.value })}
      />
      <TextField
        label="Teks di layar"
        value={value.text}
        maxLength={160}
        onChange={(event) => onChange({ ...value, text: event.target.value })}
      />
      <TextAreaField
        label="Narasi (yang diucapkan)"
        rows={2}
        value={value.narration}
        maxLength={600}
        onChange={(event) => onChange({ ...value, narration: event.target.value })}
      />
    </div>
  );
}

function RecipeEditor({
  initial,
  busy,
  onSubmit,
  onCancel,
}: {
  initial: SmVideoRecipe;
  busy: boolean;
  onSubmit: (recipe: SmVideoRecipe) => void;
  onCancel: () => void;
}) {
  const [recipe, setRecipe] = useState(initial);
  const [tags, setTags] = useState(tagsText(initial.hashtags));
  const setPoint = (index: number, next: SmVideoSegment) =>
    setRecipe({ ...recipe, points: recipe.points.map((p, i) => (i === index ? next : p)) });
  const maxPoints = recipe.template === 'kutipan' ? 1 : 6;

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ ...recipe, hashtags: parseTags(tags) });
      }}
    >
      <SelectField
        label="Gaya video"
        value={recipe.template}
        onChange={(event) =>
          setRecipe({ ...recipe, template: event.target.value as SmVideoRecipe['template'] })
        }
      >
        {SM_TEMPLATES.map((key) => (
          <option key={key} value={key}>
            {SM_TEMPLATE_INFO[key].label}
          </option>
        ))}
      </SelectField>
      <SegmentFields
        label="Hook (layar pertama)"
        value={recipe.hook}
        onChange={(hook) => setRecipe({ ...recipe, hook })}
      />
      {recipe.points.slice(0, maxPoints).map((point, index) => (
        <SegmentFields
          // oxlint-disable-next-line react/no-array-index-key -- points have no identity
          key={index}
          label={`Poin ${index + 1}`}
          value={point}
          onChange={(next) => setPoint(index, next)}
          {...(recipe.points.length > 1
            ? {
                onRemove: () =>
                  setRecipe({ ...recipe, points: recipe.points.filter((_, i) => i !== index) }),
              }
            : {})}
        />
      ))}
      {recipe.points.length < maxPoints && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() =>
            setRecipe({
              ...recipe,
              points: [...recipe.points, { heading: '', text: '', narration: '' }],
            })
          }
        >
          <Icon name="plus" className="size-4" /> Tambah poin
        </Button>
      )}
      <SegmentFields
        label="Ajakan penutup (CTA)"
        value={recipe.cta}
        onChange={(cta) => setRecipe({ ...recipe, cta })}
      />
      <TextAreaField
        label="Caption"
        rows={4}
        value={recipe.caption}
        maxLength={2200}
        onChange={(event) => setRecipe({ ...recipe, caption: event.target.value })}
      />
      <TextField
        label="Hashtag"
        value={tags}
        hint="Pisahkan dengan spasi, maksimal 15."
        onChange={(event) => setTags(event.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Batal
        </Button>
        <Button type="submit" loading={busy}>
          Simpan & buat ulang video
        </Button>
      </div>
    </form>
  );
}

function ScriptView({ recipe }: { recipe: SmVideoRecipe }) {
  const segments = [
    { label: 'Hook', segment: recipe.hook },
    ...recipe.points.map((segment, index) => ({ label: `Poin ${index + 1}`, segment })),
    { label: 'Penutup', segment: recipe.cta },
  ];
  return (
    <div className="space-y-3 text-sm">
      <ol className="space-y-2">
        {segments.map(({ label, segment }) => (
          <li key={label} className="rounded-lg bg-slate-50 p-2.5">
            <p className="text-xs font-semibold text-slate-500">{label}</p>
            <p className="font-medium text-slate-900">
              {segment.heading && <span className="text-violet-700">{segment.heading} · </span>}
              {segment.text}
            </p>
            <p className="mt-0.5 text-slate-600 italic">“{segment.narration}”</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ContentPanel({
  projectId,
  content,
  canManage,
  busy,
  act,
  onDone,
}: {
  projectId: string;
  content: SmContentDto;
  canManage: boolean;
  busy: string | null;
  act: Act;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<Mode>('view');
  // When the panel opened: decides whether review actions are still allowed.
  const [openedAt] = useState(() => Date.now());
  const [caption, setCaption] = useState(content.recipe?.caption ?? '');
  const [tags, setTags] = useState(tagsText(content.recipe?.hashtags ?? []));
  const [note, setNote] = useState('');
  const [when, setWhen] = useState(toLocalInput(content.scheduledAt));
  const run = (key: string, action: () => Promise<SmMandateDetailResponse>, close = false) =>
    void act(key, action).then((ok) => {
      if (!ok) return;
      setMode('view');
      if (close) onDone();
    });

  const { status, recipe, render } = content;
  const editable = ['review', 'approved', 'postponed', 'failed'].includes(status);
  const revisable = ['planned', 'review', 'approved', 'postponed', 'failed'].includes(status);
  const reschedulable = !['publishing', 'published', 'cancelled'].includes(status);
  const minutesLeft = (new Date(content.scheduledAt).getTime() - openedAt) / 60_000;
  const locked = minutesLeft < SM_REVIEW_DEADLINE_MINUTES;
  const hasVideo = render?.status === 'succeeded' && !content.mediaDeleted;

  if (mode === 'edit' && recipe)
    return (
      <RecipeEditor
        initial={recipe}
        busy={busy === 'content'}
        onCancel={() => setMode('view')}
        onSubmit={(next) =>
          run('content', () => smService.editContentRecipe(projectId, content.id, next))
        }
      />
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <ContentStatusBadge status={status} />
        <span className="text-slate-600">Tayang {formatWhen(content.scheduledAt)}</span>
        {content.externalUrl && (
          <a
            href={content.externalUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline"
          >
            Lihat di Instagram <Icon name="external" className="size-3.5" />
          </a>
        )}
      </div>
      {content.errorMessage && (status === 'postponed' || status === 'failed') && (
        <Alert variant="warning">{content.errorMessage}</Alert>
      )}
      {content.revisionNote && status === 'scripting' && (
        <Alert variant="info">Sedang direvisi: “{content.revisionNote}”</Alert>
      )}

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <div className="mx-auto flex aspect-[9/16] w-full max-w-[240px] items-center justify-center overflow-hidden rounded-lg bg-slate-100">
          {hasVideo && render ? (
            <video
              src={smService.renderUrl(render.id, 'video')}
              poster={smService.renderUrl(render.id, 'thumbnail')}
              controls
              preload="metadata"
              className="size-full object-contain"
            />
          ) : status === 'scripting' || status === 'rendering' ? (
            <div className="flex flex-col items-center gap-2 px-4 text-center text-xs text-slate-500">
              <Spinner className="size-6" />
              {status === 'scripting'
                ? 'Creator sedang menulis naskah'
                : render?.status === 'running'
                  ? `Merender ${render.progress}%`
                  : content.rushRequested
                    ? 'Menunggu giliran render'
                    : 'Menunggu giliran render (malam hari, kecuali tayang < 48 jam)'}
            </div>
          ) : (
            <p className="px-4 text-center text-xs text-slate-500">
              {content.mediaDeleted
                ? 'Berkas video sudah dihapus setelah tayang.'
                : status === 'planned'
                  ? 'Produksi otomatis dimulai sekitar seminggu sebelum jadwal, atau klik "Produksi sekarang".'
                  : 'Belum ada video.'}
            </p>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <div>
            <p className="font-semibold text-slate-900">{content.title}</p>
            <p className="text-sm text-slate-600">{content.summary}</p>
          </div>
          {recipe ? <ScriptView recipe={recipe} /> : null}
        </div>
      </div>

      {canManage && status === 'review' && mode === 'view' && !locked && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-semibold text-amber-900">Caption & hashtag</p>
          <TextAreaField
            label="Caption"
            rows={4}
            value={caption}
            maxLength={2200}
            onChange={(event) => setCaption(event.target.value)}
          />
          <TextField
            label="Hashtag"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
          />
          <p className="text-xs text-amber-800">
            Mengubah caption/hashtag tidak perlu membuat ulang video. Persetujuan paling lambat{' '}
            {SM_REVIEW_DEADLINE_MINUTES} menit sebelum jadwal; lewat dari itu konten ditunda.
          </p>
        </div>
      )}

      {mode === 'revise' && (
        <div className="space-y-2">
          <TextAreaField
            label="Apa yang perlu diubah?"
            rows={3}
            value={note}
            maxLength={2000}
            placeholder="mis. Hook kurang kuat, pakai contoh biaya nyata, CTA ajak komentar."
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMode('view')}>
              Batal
            </Button>
            <Button
              loading={busy === 'content'}
              disabled={!note.trim()}
              onClick={() =>
                run('content', () => smService.reviseContent(projectId, content.id, note.trim()))
              }
            >
              Kirim ke Creator
            </Button>
          </div>
        </div>
      )}

      {mode === 'reschedule' && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField
            label="Jadwal baru (WIB)"
            type="datetime-local"
            value={when}
            onChange={(event) => setWhen(event.target.value)}
          />
          <Button variant="ghost" onClick={() => setMode('view')}>
            Batal
          </Button>
          <Button
            loading={busy === 'content'}
            disabled={!when}
            onClick={() =>
              run('content', () =>
                smService.rescheduleContent(projectId, content.id, fromLocalInput(when)),
              )
            }
          >
            Simpan jadwal
          </Button>
        </div>
      )}

      {canManage && mode === 'view' && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          {status !== 'cancelled' && reschedulable && (
            <Button
              variant="dangerGhost"
              size="sm"
              onClick={() =>
                run('content', () => smService.cancelContent(projectId, content.id), true)
              }
            >
              Batalkan konten
            </Button>
          )}
          {reschedulable && (
            <Button variant="ghost" size="sm" onClick={() => setMode('reschedule')}>
              <Icon name="calendar" className="size-4" /> Jadwal ulang
            </Button>
          )}
          {revisable && !locked && (
            <Button variant="secondary" size="sm" onClick={() => setMode('revise')}>
              Minta revisi
            </Button>
          )}
          {editable && recipe && !locked && (
            <Button variant="secondary" size="sm" onClick={() => setMode('edit')}>
              <Icon name="edit" className="size-4" /> Ubah naskah
            </Button>
          )}
          {status === 'failed' && recipe && !hasVideo && !locked && (
            <Button
              size="sm"
              loading={busy === 'content'}
              onClick={() =>
                run('content', () => smService.editContentRecipe(projectId, content.id, recipe))
              }
            >
              <Icon name="refresh" className="size-4" /> Buat video lagi
            </Button>
          )}
          {status === 'planned' && !locked && (
            <Button
              size="sm"
              loading={busy === 'content'}
              onClick={() =>
                run('content', () => smService.produceContentNow(projectId, content.id))
              }
            >
              <Icon name="play" className="size-4" /> Produksi sekarang
            </Button>
          )}
          {status === 'review' && !locked && (
            <Button
              size="sm"
              loading={busy === 'content'}
              onClick={() =>
                run(
                  'content',
                  () =>
                    smService.approveContent(projectId, content.id, {
                      caption,
                      hashtags: parseTags(tags),
                    }),
                  true,
                )
              }
            >
              <Icon name="check" className="size-4" /> Setujui
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
