/**
 * One content piece of a running campaign: its video and script, and what the owner can
 * do now (approve, edit the script, ask for a revision, reschedule, cancel).
 */
import type { ProductionStatus } from './production-status';
import {
  SM_COMPOSE_LAYOUT_INFO,
  SM_CONTENT_STATUS_LABELS,
  SM_MUSIC_MOOD_LABELS,
  SM_MUSIC_MOODS,
  SM_REVIEW_DEADLINE_MINUTES,
  SM_SCENE_INFO,
  SM_TEMPLATE_INFO,
  SM_TEMPLATES,
  SM_VISUAL_STYLE_INFO,
  SM_VISUAL_STYLES,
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

/** Where a content in production stands (spinner, waiting, failed with retry). */
export function ProductionNote({
  status,
  canRetry,
  busy,
  onRetry,
  compact = false,
}: {
  status: ProductionStatus;
  canRetry: boolean;
  busy: boolean;
  onRetry: () => void;
  /** One line for the content list. */
  compact?: boolean;
}) {
  const failed = status.tone === 'failed';
  const color = failed
    ? 'text-red-700'
    : status.tone === 'paused'
      ? 'text-amber-700'
      : 'text-slate-600';
  if (compact)
    return (
      <p className={`flex items-center gap-1.5 text-xs ${color}`}>
        {status.tone === 'busy' && <Spinner className="size-3.5 text-violet-600" />}
        <span>
          {status.text}
          {status.detail && status.tone === 'busy' && (
            <span className="text-slate-400"> · {status.detail}</span>
          )}
        </span>
      </p>
    );
  return (
    <div className={`flex flex-col items-center gap-2 px-4 text-center text-xs ${color}`}>
      {status.tone === 'busy' || status.tone === 'waiting' ? (
        <Spinner className="size-6 text-violet-600" />
      ) : (
        <Icon name={failed ? 'alert' : 'pause'} className="size-6" />
      )}
      <p className="font-medium">{status.text}</p>
      {status.detail && <p className="text-slate-500">{status.detail}</p>}
      {failed && canRetry && (
        <Button size="sm" variant="secondary" loading={busy} onClick={onRetry}>
          <Icon name="refresh" className="size-3.5" /> Coba lagi sekarang
        </Button>
      )}
    </div>
  );
}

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

/** One screen of the video: a compact row (like "Ukuran sukses"), fields when opened. */
function SegmentFields({
  label,
  value,
  open,
  onToggle,
  onChange,
  onRemove,
  animated = false,
}: {
  label: string;
  value: SmVideoSegment;
  /** animasi-2d: the scene plan can be edited too. */
  animated?: boolean;
  open: boolean;
  onToggle: () => void;
  onChange: (next: SmVideoSegment) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="min-w-0 text-sm">
          <span className="block truncate font-medium text-slate-900">
            <span className="text-slate-500">{label} · </span>
            {value.heading || value.text || '(belum diisi)'}
          </span>
          {(value.heading ? value.text : value.narration) && (
            <span className="block truncate text-xs text-slate-500">
              {value.heading ? value.text : `Narasi: ${value.narration}`}
            </span>
          )}
        </span>
        <span className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" aria-expanded={open} onClick={onToggle}>
            <Icon name={open ? 'chevronUp' : 'edit'} className="size-4" /> {open ? 'Tutup' : 'Ubah'}
          </Button>
          {onRemove && (
            <Button
              variant="dangerGhost"
              size="sm"
              aria-label={`Hapus ${label}`}
              onClick={onRemove}
            >
              <Icon name="trash" className="size-4" />
            </Button>
          )}
        </span>
      </div>
      {open && (
        <div className="space-y-2 border-t border-slate-100 p-3">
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
            rows={3}
            value={value.narration}
            maxLength={600}
            onChange={(event) => onChange({ ...value, narration: event.target.value })}
          />
          {animated && (
            <TextAreaField
              label="Rencana adegan (apa yang terjadi di layar)"
              hint="Diubah → adegan layar ini dibuat ulang oleh Sutradara Adegan sebelum dirender."
              rows={4}
              value={value.plan ?? ''}
              maxLength={700}
              onChange={(event) => onChange({ ...value, plan: event.target.value })}
            />
          )}
        </div>
      )}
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
  // Stable keys for the points (they can be added and removed).
  const [uids, setUids] = useState(() => initial.points.map((_, index) => index));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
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
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Gaya visual"
          value={recipe.visualStyle}
          onChange={(event) =>
            setRecipe({
              ...recipe,
              visualStyle: event.target.value as SmVideoRecipe['visualStyle'],
            })
          }
        >
          {SM_VISUAL_STYLES.map((key) => (
            <option key={key} value={key}>
              {SM_VISUAL_STYLE_INFO[key].label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Susunan video"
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
        <SelectField
          label="Musik latar"
          value={recipe.musicMood ?? ''}
          onChange={(event) =>
            setRecipe({
              ...recipe,
              musicMood: (event.target.value || null) as SmVideoRecipe['musicMood'],
            })
          }
        >
          {SM_MUSIC_MOODS.map((key) => (
            <option key={key} value={key}>
              {SM_MUSIC_MOOD_LABELS[key]}
            </option>
          ))}
          <option value="">Tanpa musik</option>
        </SelectField>
      </div>
      {recipe.visualStyle === 'animasi-2d' && (
        <p className="text-xs text-slate-500">
          Animasi tiap layar dibuat Sutradara Adegan dari rencana adegannya. Layar tanpa rencana
          adegan (mis. poin baru) memakai adegan template yang cocok dengan teksnya.
        </p>
      )}
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">Isi video (urut per layar)</p>
        <SegmentFields
          animated={recipe.visualStyle === 'animasi-2d'}
          label="Hook"
          value={recipe.hook}
          open={open.has('hook')}
          onToggle={() => toggle('hook')}
          onChange={(hook) => setRecipe({ ...recipe, hook })}
        />
        {recipe.points.slice(0, maxPoints).map((point, index) => {
          const key = `p${uids[index] ?? index}`;
          return (
            <SegmentFields
              key={key}
              animated={recipe.visualStyle === 'animasi-2d'}
              label={`Poin ${index + 1}`}
              value={point}
              open={open.has(key)}
              onToggle={() => toggle(key)}
              onChange={(next) => setPoint(index, next)}
              {...(recipe.points.length > 1
                ? {
                    onRemove: () => {
                      setRecipe({
                        ...recipe,
                        points: recipe.points.filter((_, i) => i !== index),
                      });
                      setUids(uids.filter((_, i) => i !== index));
                    },
                  }
                : {})}
            />
          );
        })}
        {recipe.points.length < maxPoints && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              const uid = Math.max(-1, ...uids) + 1;
              setRecipe({
                ...recipe,
                points: [...recipe.points, { heading: '', text: '', narration: '' }],
              });
              setUids([...uids, uid]);
              setOpen((current) => new Set(current).add(`p${uid}`));
            }}
          >
            <Icon name="plus" className="size-4" /> Tambah poin
          </Button>
        )}
        <SegmentFields
          animated={recipe.visualStyle === 'animasi-2d'}
          label="Penutup (CTA)"
          value={recipe.cta}
          open={open.has('cta')}
          onToggle={() => toggle('cta')}
          onChange={(cta) => setRecipe({ ...recipe, cta })}
        />
      </div>
      <TextField
        label="Judul cover (opsional)"
        value={recipe.coverTitle}
        maxLength={60}
        placeholder={recipe.hook.text}
        onChange={(event) => setRecipe({ ...recipe, coverTitle: event.target.value })}
      />
      <p className="-mt-2 text-xs text-slate-500">
        Kosong = memakai teks hook. Kalau yang diubah hanya judul cover, caption, atau hashtag,
        videonya tidak dirender ulang (cover dibuat ulang dalam hitungan detik).
      </p>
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

/** The scene of an animasi-2d screen: plan, status, and "Tulis ulang adegan". */
function SceneInfo({
  segment,
  canRewrite,
  busy,
  onRewrite,
}: {
  segment: SmVideoSegment;
  canRewrite: boolean;
  busy: boolean;
  onRewrite: (note: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const scene = segment.scene;
  if (!segment.plan) return null;
  return (
    <div className="mt-1.5 space-y-1.5 rounded-md border border-slate-200 bg-white p-2 text-xs">
      <p className="text-slate-600">
        <span className="font-semibold text-slate-700">Rencana adegan: </span>
        {segment.plan}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {scene?.status === 'ok' && <Badge color="green">Animasi AI · versi {scene.version}</Badge>}
        {scene?.status === 'fallback' && <Badge color="amber">Adegan template (cadangan)</Badge>}
        {scene?.status === 'pending' && <Badge color="violet">Menunggu Sutradara Adegan</Badge>}
        {!scene && <Badge color="gray">Belum ada animasi</Badge>}
        {scene?.note && <span className="text-slate-500">Catatan: “{scene.note}”</span>}
        {canRewrite && !asking && scene?.status !== 'pending' && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAsking(true)}>
            <Icon name="refresh" className="size-3.5" /> Tulis ulang adegan
          </Button>
        )}
      </div>
      {scene?.error && (
        <details className="text-amber-800">
          <summary className="cursor-pointer">
            {scene.status === 'ok' ? 'Tulis ulang terakhir gagal' : 'Kenapa memakai template?'}
          </summary>
          <p className="mt-1 whitespace-pre-line text-slate-600">{scene.error}</p>
        </details>
      )}
      {asking && (
        <div className="space-y-2">
          <TextAreaField
            label="Apa yang perlu diubah? (opsional)"
            rows={2}
            maxLength={600}
            value={note}
            placeholder="Mis. ikannya lebih besar, aliran air lebih jelas, tambahkan label filter"
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                onRewrite(note.trim());
                setAsking(false);
                setNote('');
              }}
            >
              Tulis ulang
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
              Batal
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ScriptView({
  recipe,
  canRewrite = false,
  busy = false,
  onRewrite,
}: {
  recipe: SmVideoRecipe;
  canRewrite?: boolean;
  busy?: boolean;
  onRewrite?: (screen: number, note: string) => void;
}) {
  const segments = [
    { label: 'Hook', segment: recipe.hook },
    ...recipe.points.map((segment, index) => ({ label: `Poin ${index + 1}`, segment })),
    { label: 'Penutup', segment: recipe.cta },
  ];
  const animated = recipe.visualStyle === 'animasi-2d';
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-slate-500">
        Gaya visual: <b>{SM_VISUAL_STYLE_INFO[recipe.visualStyle].label}</b> · Susunan:{' '}
        <b>{SM_TEMPLATE_INFO[recipe.template].label}</b> · Musik:{' '}
        <b>{recipe.musicMood ? SM_MUSIC_MOOD_LABELS[recipe.musicMood] : 'Tanpa musik'}</b>
      </p>
      <ol className="space-y-2">
        {segments.map(({ label, segment }, index) => (
          <li key={label} className="rounded-lg bg-slate-50 p-2.5">
            <p className="text-xs font-semibold text-slate-500">
              {label}
              {animated && segment.visual && !segment.plan && (
                <span className="font-normal">
                  {' '}
                  · Adegan: {SM_SCENE_INFO[segment.visual.scene]}
                  {segment.visual.layout &&
                    ` (${SM_COMPOSE_LAYOUT_INFO[segment.visual.layout].label.toLowerCase()})`}
                </span>
              )}
            </p>
            <p className="font-medium text-slate-900">
              {segment.heading && <span className="text-violet-700">{segment.heading} · </span>}
              {segment.text}
            </p>
            <p className="mt-0.5 text-slate-600 italic">“{segment.narration}”</p>
            {animated && (
              <SceneInfo
                segment={segment}
                canRewrite={canRewrite && Boolean(onRewrite)}
                busy={busy}
                onRewrite={(note) => onRewrite?.(index, note)}
              />
            )}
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
  production = null,
}: {
  projectId: string;
  content: SmContentDto;
  canManage: boolean;
  busy: string | null;
  act: Act;
  onDone: () => void;
  /** Script/animation in progress: where it stands. */
  production?: ProductionStatus | null;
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
  // While a new version is being made the old video is gone from view (it is replaced and
  // its file removed once the new one is rendered): the progress shows instead.
  const hasVideo =
    render?.status === 'succeeded' && !content.mediaDeleted && status !== 'scripting';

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
        <div className="space-y-2">
          <div className="mx-auto flex aspect-[9/16] w-full max-w-[240px] items-center justify-center overflow-hidden rounded-lg bg-slate-100">
            {hasVideo && render ? (
              <video
                src={smService.renderUrl(render.id, 'video')}
                poster={`${smService.renderUrl(render.id, 'thumbnail')}?v=${encodeURIComponent(recipe?.coverTitle ?? '')}`}
                controls
                preload="metadata"
                className="size-full object-contain"
              />
            ) : status === 'scripting' && production ? (
              <ProductionNote
                status={production}
                canRetry={canManage}
                busy={busy === 'retry'}
                onRetry={() => void act('retry', () => smService.retryProduce(projectId))}
              />
            ) : status === 'scripting' || status === 'rendering' ? (
              <div className="flex flex-col items-center gap-2 px-4 text-center text-xs text-slate-500">
                <Spinner className="size-6" />
                {status === 'scripting'
                  ? recipe && !content.revisionNote
                    ? 'Sutradara Adegan sedang membuat animasi'
                    : 'Creator sedang menulis naskah'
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
          {hasVideo && render && (
            <a
              href={`${smService.renderUrl(render.id, 'thumbnail')}?v=${encodeURIComponent(recipe?.coverTitle ?? '')}`}
              target="_blank"
              rel="noreferrer"
              className="mx-auto flex max-w-[240px] items-center gap-2 rounded-lg border border-slate-200 p-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              <img
                src={`${smService.renderUrl(render.id, 'thumbnail')}?v=${encodeURIComponent(recipe?.coverTitle ?? '')}`}
                alt="Cover Reels"
                className="h-16 w-9 rounded object-cover"
              />
              <span>
                <span className="block font-medium text-slate-800">Cover Reels</span>
                Dipasang sebagai cover saat diunggah ke Instagram.
              </span>
            </a>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <div>
            <p className="font-semibold text-slate-900">{content.title}</p>
            <p className="text-sm text-slate-600">{content.summary}</p>
          </div>
          {recipe ? (
            <ScriptView
              recipe={recipe}
              canRewrite={canManage && editable && !locked}
              busy={busy === 'content'}
              onRewrite={(screen, sceneNote) =>
                run('content', () =>
                  smService.rewriteScene(projectId, content.id, screen, sceneNote),
                )
              }
            />
          ) : null}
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
