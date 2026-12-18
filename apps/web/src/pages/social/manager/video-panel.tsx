/**
 * "Pengaturan video" (its own page, plus a summary card on the campaign detail page): the
 * campaign's narration voice (Edge TTS, filtered by the campaign
 * language, or typed manually), a "Coba dengar" preview, the look (color palette,
 * backsound), and a sample video per template and visual style so the owner can judge
 * them before production starts.
 */
import {
  SM_BACKDROP_INFO,
  SM_BACKDROPS,
  SM_PALETTE_COLORS,
  SM_PALETTES,
  SM_TEMPLATE_INFO,
  SM_TEMPLATES,
  SM_VISUAL_STYLE_INFO,
  SM_VISUAL_STYLES,
  type SmCampaignDto,
  type SmMandateDetailResponse,
  type SmPaletteColors,
  type SmThemeDto,
  type SmRenderDto,
  type SmTemplate,
  type SmVideoSettings,
  type SmVisualStyle,
  type SmVoiceDto,
} from '@ai-preneur/shared';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge, Card } from '../../../components/ui/feedback';
import { SelectField, TextField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { cn } from '../../../lib/cn';
import { errorMessage } from '../../../lib/errors';
import * as smService from '../../../services/pm-social.service';

const MANUAL = '__manual__';

/** "id-ID-ArdiNeural" → "Ardi". */
function voiceName(shortName: string): string {
  return (
    shortName
      .split('-')
      .slice(2)
      .join('-')
      .replace(/Neural$/, '') || shortName
  );
}

function voiceLabel(voice: SmVoiceDto): string {
  const name = voiceName(voice.shortName);
  const gender =
    voice.gender === 'Female' ? 'perempuan' : voice.gender === 'Male' ? 'laki-laki' : '';
  return `${name} · ${voice.locale}${gender ? ` · ${gender}` : ''}${voice.multilingual ? ' · multibahasa' : ''}`;
}

function VoiceSettings({
  campaign,
  canManage,
  busy,
  onSave,
}: {
  campaign: SmCampaignDto;
  canManage: boolean;
  busy: boolean;
  onSave: (settings: { voice: string; rate: number; pitch: number }) => void;
}) {
  const [voices, setVoices] = useState<SmVoiceDto[] | null>(null);
  const [voicesError, setVoicesError] = useState<string | null>(null);
  const [voice, setVoice] = useState(campaign.voice);
  const [manual, setManual] = useState(false);
  const [rate, setRate] = useState(campaign.voiceRate);
  const [pitch, setPitch] = useState(campaign.voicePitch);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const audioUrl = useRef<string | null>(null);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    smService
      .listVoices(controller.signal)
      .then(setVoices)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setVoicesError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);
  useEffect(
    () => () => {
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    },
    [],
  );

  const prefix = campaign.language === 'en' ? 'en-' : 'id-';
  const options = (voices ?? []).filter(
    (item) => item.locale.startsWith(prefix) || item.multilingual,
  );
  const listed = options.some((item) => item.shortName === voice);
  const showManual = manual || voicesError !== null || (voices !== null && !listed);
  const dirty =
    voice !== campaign.voice || rate !== campaign.voiceRate || pitch !== campaign.voicePitch;

  const preview = async () => {
    setPreviewError(null);
    setPreviewing(true);
    try {
      const blob = await smService.previewVoice({
        voice: voice.trim(),
        rate,
        pitch,
        language: campaign.language,
      });
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
      audioUrl.current = URL.createObjectURL(blob);
      setAudioSrc(audioUrl.current);
    } catch (error) {
      setPreviewError(errorMessage(error));
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="Suara narasi"
          value={showManual ? MANUAL : voice}
          disabled={!canManage || (voices === null && !voicesError)}
          onChange={(event) => {
            if (event.target.value === MANUAL) {
              setManual(true);
            } else {
              setManual(false);
              setVoice(event.target.value);
            }
          }}
          hint={
            voicesError
              ? `Daftar suara tidak bisa dimuat (${voicesError}). Isi kode suara manual.`
              : 'Disaring sesuai bahasa campaign.'
          }
        >
          {voices === null && !voicesError && <option value={voice}>Memuat daftar suara…</option>}
          {options.map((item) => (
            <option key={item.shortName} value={item.shortName}>
              {voiceLabel(item)}
            </option>
          ))}
          <option value={MANUAL}>Isi kode suara manual…</option>
        </SelectField>
        {showManual && (
          <TextField
            label="Kode suara"
            value={voice}
            disabled={!canManage}
            placeholder="mis. en-GB-RyanNeural"
            onChange={(event) => setVoice(event.target.value)}
            hint="Kode Edge TTS (ShortName)."
          />
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">
            Kecepatan: {rate > 0 ? `+${rate}` : rate}%
          </span>
          <input
            type="range"
            min={-50}
            max={50}
            step={5}
            value={rate}
            disabled={!canManage}
            onChange={(event) => setRate(Number(event.target.value))}
            className="mt-2 w-full accent-primary-600"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">
            Nada: {pitch > 0 ? `+${pitch}` : pitch} Hz
          </span>
          <input
            type="range"
            min={-20}
            max={20}
            step={2}
            value={pitch}
            disabled={!canManage}
            onChange={(event) => setPitch(Number(event.target.value))}
            className="mt-2 w-full accent-primary-600"
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          loading={previewing}
          disabled={!voice.trim()}
          onClick={() => void preview()}
        >
          <Icon name="play" className="size-4" /> Coba dengar
        </Button>
        {canManage && (
          <Button
            size="sm"
            loading={busy}
            disabled={!dirty || !voice.trim()}
            onClick={() => onSave({ voice: voice.trim(), rate, pitch })}
          >
            Simpan suara
          </Button>
        )}
        {audioSrc && <audio src={audioSrc} controls autoPlay className="h-9" />}
      </div>
      {previewError && <Alert>{previewError}</Alert>}
    </div>
  );
}

/** A theme swatch: the gradient and the two accents. */
function ThemeSwatch({ colors }: { colors: SmPaletteColors }) {
  return (
    <span
      className="relative block h-16 w-11 overflow-hidden rounded-md"
      style={{ background: `linear-gradient(160deg, ${colors.from}, ${colors.to})` }}
    >
      <span
        className="absolute right-1 bottom-1 size-3 rounded-full"
        style={{ background: colors.accent }}
      />
      <span
        className="absolute right-4.5 bottom-1 size-2 rounded-full"
        style={{ background: colors.accent2 }}
      />
    </span>
  );
}

function ThemeSettings({
  campaign,
  themes,
  themeJob,
  canManage,
  busy,
  onSave,
  onRequest,
  onDelete,
}: {
  campaign: SmCampaignDto;
  themes: SmThemeDto[];
  themeJob: SmMandateDetailResponse['themeJob'];
  canManage: boolean;
  busy: string | null;
  onSave: (settings: SmVideoSettings) => void;
  onRequest: (direction: string) => void;
  onDelete: (themeId: string) => void;
}) {
  const [theme, setTheme] = useState(campaign.theme);
  const [music, setMusic] = useState(campaign.music);
  const [backdrop, setBackdrop] = useState<string>(campaign.backdrop ?? '');
  const [direction, setDirection] = useState('');
  const dirty =
    theme !== campaign.theme || music !== campaign.music || backdrop !== (campaign.backdrop ?? '');
  const making = themeJob?.status === 'queued' || themeJob?.status === 'running';
  const options = [
    ...themes.map((item) => ({
      ref: item.ref,
      name: item.name,
      hint: item.description,
      colors: item.colors,
      ai: item,
    })),
    ...SM_PALETTES.map((key) => ({
      ref: key as string,
      name: SM_PALETTE_COLORS[key].label,
      hint: 'Tema bawaan',
      colors: SM_PALETTE_COLORS[key],
      ai: null,
    })),
  ];
  const themeBackdrop = options.find((option) => option.ref === theme)?.colors.backdrop;
  const suggestion = campaign.themeSuggestion;
  const suggested = suggestion
    ? options.find((option) => option.ref === suggestion.theme)
    : undefined;
  // This campaign's AI themes, the chosen/suggested one and the built-ins up front;
  // AI themes of other campaigns folded under "Tema lain".
  const isMain = (option: (typeof options)[number]) =>
    !option.ai ||
    option.ai.forThisCampaign ||
    option.ref === campaign.theme ||
    option.ref === suggestion?.theme;
  const mainOptions = options.filter(isMain);
  const otherOptions = options.filter((option) => !isMain(option));
  const renderOption = (option: (typeof options)[number]) => {
    const selected = option.ref === theme;
    return (
      <div key={option.ref} className="relative">
        <button
          type="button"
          role="radio"
          aria-checked={selected}
          title={option.hint}
          disabled={!canManage}
          onClick={() => setTheme(option.ref)}
          className={`flex w-24 flex-col items-center gap-1 rounded-lg border p-1.5 text-center text-xs ${
            selected
              ? 'border-primary-500 ring-2 ring-primary-200'
              : 'border-slate-200 hover:border-slate-300'
          } disabled:cursor-not-allowed`}
        >
          <ThemeSwatch colors={option.colors} />
          {option.colors.light && <span className="text-[10px] text-slate-500">Terang</span>}
          <span className="line-clamp-2 leading-tight text-slate-700">{option.name}</span>
          {option.ref === suggestion?.theme ? (
            <span className="text-[10px] font-medium text-primary-600">Pilihan AI</span>
          ) : (
            option.ai?.forThisCampaign && (
              <span className="text-[10px] text-primary-600">AI · campaign ini</span>
            )
          )}
        </button>
        {option.ai && canManage && option.ref !== campaign.theme && (
          <button
            type="button"
            aria-label={`Hapus tema ${option.name}`}
            disabled={busy !== null}
            onClick={() => option.ai && onDelete(option.ai.id)}
            className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-slate-200 bg-white text-xs text-slate-500 hover:text-red-600"
          >
            ×
          </button>
        )}
      </div>
    );
  };
  return (
    <div className="space-y-3">
      {suggestion && suggested && (
        <div className="flex flex-wrap items-start gap-3 rounded-lg border border-primary-100 bg-primary-50 p-3 text-sm">
          <ThemeSwatch colors={suggested.colors} />
          <div className="min-w-48 flex-1">
            <p className="font-medium text-slate-800">
              {campaign.theme === suggestion.theme ? 'Dipilih AI' : 'Rekomendasi AI'}:{' '}
              {suggested.name}
            </p>
            {suggestion.reason && <p className="text-slate-600">{suggestion.reason}</p>}
            {campaign.themeByOwner && campaign.theme !== suggestion.theme && (
              <p className="mt-1 text-xs text-slate-500">
                Anda sudah memilih tema sendiri, jadi rekomendasi ini tidak dipasang otomatis.
              </p>
            )}
          </div>
          {canManage && theme !== suggestion.theme && (
            <Button variant="secondary" size="sm" onClick={() => setTheme(suggestion.theme)}>
              Pilih rekomendasi
            </Button>
          )}
        </div>
      )}
      <div>
        <p className="mb-1.5 text-sm text-slate-700">Tema video</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tema video">
          {mainOptions.map(renderOption)}
        </div>
        {otherOptions.length > 0 && (
          <details className="mt-3" open={otherOptions.some((option) => option.ref === theme)}>
            <summary className="cursor-pointer text-sm text-slate-600 select-none hover:text-slate-900">
              Tema lain ({otherOptions.length})
            </summary>
            <p className="mt-1 mb-2 text-xs text-slate-500">Tema AI dari campaign lain.</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tema lain">
              {otherOptions.map(renderOption)}
            </div>
          </details>
        )}
      </div>
      {canManage && (
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="mb-2 text-sm text-slate-700">
            Buat 3 tema warna baru dengan AI, sesuai topik campaign.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <TextField
                label="Arahan (opsional)"
                maxLength={300}
                placeholder="mis. segar dan alami, nuansa hijau"
                value={direction}
                onChange={(event) => setDirection(event.target.value)}
              />
            </div>
            <Button
              variant="secondary"
              loading={busy === 'themes'}
              disabled={making}
              onClick={() => onRequest(direction)}
            >
              Buat tema dengan AI
            </Button>
          </div>
          {making && (
            <p className="mt-2 text-xs text-slate-500">
              Desainer Tema sedang membuat 3 tema… (menunggu giliran AI, bisa beberapa menit)
            </p>
          )}
          {themeJob?.status === 'failed' && (
            <p className="mt-2 text-xs text-red-600">Gagal membuat tema: {themeJob.message}</p>
          )}
        </div>
      )}
      <SelectField
        label="Motif latar (bergerak di belakang video)"
        value={backdrop}
        disabled={!canManage}
        onChange={(event) => setBackdrop(event.target.value)}
      >
        <option value="">
          Ikuti tema
          {themeBackdrop ? ` (${SM_BACKDROP_INFO[themeBackdrop].label.toLowerCase()})` : ''}
        </option>
        {SM_BACKDROPS.map((key) => (
          <option key={key} value={key}>
            {SM_BACKDROP_INFO[key].label} — {SM_BACKDROP_INFO[key].hint}
          </option>
        ))}
      </SelectField>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={music}
          disabled={!canManage}
          onChange={(event) => setMusic(event.target.checked)}
        />
        <span>
          Musik latar & efek suara
          <span className="block text-xs text-slate-500">
            Musik dibuat otomatis sesuai suasana tiap konten, mengecil saat narasi berbicara, dan
            memudar pelan di akhir.
          </span>
        </span>
      </label>
      {canManage && (
        <Button
          variant="secondary"
          size="sm"
          loading={busy === 'look'}
          disabled={!dirty}
          onClick={() =>
            onSave({
              theme,
              music,
              backdrop: SM_BACKDROPS.find((key) => key === backdrop) ?? null,
            })
          }
        >
          Simpan tema, motif & musik
        </Button>
      )}
    </div>
  );
}

function formatSize(bytes: number | null): string {
  if (!bytes) return '';
  return bytes >= 1_048_576
    ? `${(bytes / 1_048_576).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`;
}

function SampleStatus({ render }: { render: SmRenderDto }) {
  if (render.status === 'queued')
    return (
      <Badge color="gray">
        Antre{render.queuePosition ? ` (${render.queuePosition} di depan)` : ''}
      </Badge>
    );
  if (render.status === 'running') return <Badge color="violet">Dirender {render.progress}%</Badge>;
  if (render.status === 'failed') return <Badge color="red">Gagal</Badge>;
  if (render.status === 'cancelled') return <Badge color="gray">Dibatalkan</Badge>;
  return (
    <Badge color="green">
      {render.durationSec ? `${Math.round(render.durationSec)} dtk` : 'Selesai'}
      {render.sizeBytes ? ` · ${formatSize(render.sizeBytes)}` : ''}
    </Badge>
  );
}

function SampleCard({
  template,
  render,
  canManage,
  busy,
  onRender,
}: {
  template: SmTemplate;
  render: SmRenderDto | undefined;
  canManage: boolean;
  busy: boolean;
  onRender: () => void;
}) {
  const info = SM_TEMPLATE_INFO[template];
  const working = render?.status === 'queued' || render?.status === 'running';
  return (
    <div className="flex flex-col rounded-lg border border-slate-200 p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-medium text-slate-900">{info.label}</span>
        {render && <SampleStatus render={render} />}
      </div>
      <p className="mb-3 text-xs text-slate-500">{info.description}</p>
      <div className="mx-auto mb-3 flex aspect-[9/16] w-full max-w-[220px] items-center justify-center overflow-hidden rounded-md bg-slate-100">
        {render?.status === 'succeeded' ? (
          <video
            src={smService.renderUrl(render.id, 'video')}
            poster={smService.renderUrl(render.id, 'thumbnail')}
            controls
            preload="none"
            className="size-full object-contain"
          />
        ) : working ? (
          <div className="flex flex-col items-center gap-2 px-4 text-center text-xs text-slate-500">
            <Spinner className="size-6" />
            {render.status === 'running' ? (
              <>
                <div className="h-1.5 w-32 overflow-hidden rounded bg-slate-200">
                  <div className="h-full bg-primary-500" style={{ width: `${render.progress}%` }} />
                </div>
                Merender…
              </>
            ) : (
              'Menunggu giliran render'
            )}
          </div>
        ) : render?.status === 'failed' ? (
          <p className="px-4 text-center text-xs text-red-600">{render.errorMessage}</p>
        ) : (
          <Icon name="play" className="size-8 text-slate-300" />
        )}
      </div>
      {canManage && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-auto"
          loading={busy}
          disabled={working}
          onClick={onRender}
        >
          {render ? 'Render ulang contoh' : 'Buat contoh video'}
        </Button>
      )}
    </div>
  );
}

type VideoProps = {
  projectId: string;
  campaign: SmCampaignDto;
  samples: SmRenderDto[];
  themes: SmThemeDto[];
};

/** The parts of the "Pengaturan video" page, shown one at a time from its side menu. */
export const VIDEO_SECTIONS = [
  { id: 'suara', label: 'Suara narasi' },
  { id: 'tema', label: 'Tema, motif & musik' },
  { id: 'contoh', label: 'Contoh video' },
] as const;

function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500">{description}</p>
    </div>
  );
}

/**
 * The "Pengaturan video" page body: voice, look and samples, each saved on its own. All stay
 * mounted (only the open one shown) so unsaved edits survive switching parts.
 */
export function VideoSettings({
  active,
  projectId,
  campaign,
  samples,
  themes,
  themeJob,
  canManage,
  busy,
  act,
}: VideoProps & {
  active: (typeof VIDEO_SECTIONS)[number]['id'];
  themeJob: SmMandateDetailResponse['themeJob'];
  canManage: boolean;
  busy: string | null;
  act: (key: string, action: () => Promise<SmMandateDetailResponse>) => Promise<boolean>;
}) {
  return (
    <>
      <Card className={cn('p-4', active !== 'suara' && 'hidden')}>
        <SectionHeading
          title="Suara narasi"
          description="Suara pembaca narasi untuk semua video campaign ini."
        />
        <VoiceSettings
          key={`${campaign.voice}|${campaign.voiceRate}|${campaign.voicePitch}`}
          campaign={campaign}
          canManage={canManage}
          busy={busy === 'voice'}
          onSave={(settings) => void act('voice', () => smService.setVoice(projectId, settings))}
        />
      </Card>
      <Card className={cn('p-4', active !== 'tema' && 'hidden')}>
        <SectionHeading
          title="Tema, motif & musik"
          description="Satu tema untuk semua video campaign ini agar feed konsisten; dipakai juga untuk cover."
        />
        <ThemeSettings
          key={`${campaign.theme}|${campaign.music}`}
          campaign={campaign}
          themes={themes}
          themeJob={themeJob}
          canManage={canManage}
          busy={busy === 'look' || busy === 'themes' || busy?.startsWith('theme:') ? busy : null}
          onSave={(settings) =>
            void act('look', () => smService.setVideoSettings(projectId, settings))
          }
          onRequest={(direction) =>
            void act('themes', () => smService.requestThemes(projectId, direction))
          }
          onDelete={(themeId) =>
            void act(`theme:${themeId}`, () => smService.deleteTheme(projectId, themeId))
          }
        />
      </Card>
      <Card className={cn('p-4', active !== 'contoh' && 'hidden')}>
        <SampleList
          projectId={projectId}
          samples={samples}
          canManage={canManage}
          busy={busy}
          act={act}
        />
      </Card>
    </>
  );
}

/** The current video settings in short, for the campaign detail page and the page's side menu. */
export function videoSummary({ campaign, samples, themes }: Omit<VideoProps, 'projectId'>) {
  const aiTheme = themes.find((item) => item.ref === campaign.theme);
  const builtIn = SM_PALETTES.find((key) => key === campaign.theme);
  const colors = aiTheme?.colors ?? (builtIn ? SM_PALETTE_COLORS[builtIn] : null);
  const signed = (value: number, unit: string) => `${value > 0 ? '+' : ''}${value}${unit}`;
  const ready = samples.filter((sample) => sample.status === 'succeeded').length;
  return {
    voice: `${voiceName(campaign.voice)} · ${signed(campaign.voiceRate, '%')} · ${signed(campaign.voicePitch, ' Hz')}`,
    themeName: aiTheme?.name ?? (builtIn ? SM_PALETTE_COLORS[builtIn].label : campaign.theme),
    colors,
    music: campaign.music ? 'Aktif' : 'Mati',
    samples: `${ready} dari ${SM_TEMPLATES.length * SM_VISUAL_STYLES.length} siap`,
  };
}

/** Compact card on the campaign detail page; the settings themselves live on their own page. */
export function VideoSummary({ projectId, ...rest }: VideoProps) {
  const summary = videoSummary(rest);
  const items = [
    { label: 'Suara narasi', value: summary.voice, colors: null },
    { label: 'Tema', value: summary.themeName, colors: summary.colors },
    { label: 'Musik latar', value: summary.music, colors: null },
    { label: 'Contoh video', value: summary.samples, colors: null },
  ];
  return (
    <Card className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center">
      <div className="lg:w-48 lg:shrink-0">
        <h2 className="font-semibold text-slate-900">Pengaturan video</h2>
        <p className="text-sm text-slate-500">Dipakai untuk semua video campaign ini.</p>
      </div>
      <dl className="flex flex-1 flex-wrap gap-x-8 gap-y-3 text-sm">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-slate-500">{item.label}</dt>
            <dd className="flex items-center gap-1.5 font-medium text-slate-800">
              {item.colors && (
                <span
                  aria-hidden="true"
                  className="inline-block h-4 w-6 rounded"
                  style={{
                    background: `linear-gradient(135deg, ${item.colors.from}, ${item.colors.to})`,
                  }}
                />
              )}
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
      <Link
        to={`/social/manager/${projectId}/video`}
        className="inline-flex h-9 shrink-0 items-center justify-center gap-1 self-start rounded-lg bg-primary-600 px-3 text-sm font-medium text-white hover:bg-primary-700 lg:self-auto"
      >
        Buka pengaturan <Icon name="chevronRight" className="size-4" />
      </Link>
    </Card>
  );
}

function SampleList({
  projectId,
  samples,
  canManage,
  busy,
  act,
}: {
  projectId: string;
  samples: SmRenderDto[];
  canManage: boolean;
  busy: string | null;
  act: (key: string, action: () => Promise<SmMandateDetailResponse>) => Promise<boolean>;
}) {
  const [style, setStyle] = useState<SmVisualStyle>('animasi-2d');
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-900">Contoh video</h2>
          <p className="text-sm text-slate-500">
            Render berjalan satu per satu di server, jadi bisa butuh beberapa menit.
          </p>
        </div>
        <div className="flex rounded-lg border border-slate-200 p-0.5" role="tablist">
          {SM_VISUAL_STYLES.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={key === style}
              onClick={() => setStyle(key)}
              className={`rounded-md px-3 py-1 text-sm ${
                key === style ? 'bg-primary-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {SM_VISUAL_STYLE_INFO[key].label}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-3 text-xs text-slate-500">{SM_VISUAL_STYLE_INFO[style].description}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {SM_TEMPLATES.map((template) => {
          const key = `sample:${template}:${style}`;
          return (
            <SampleCard
              key={`${template}:${style}`}
              template={template}
              render={samples.find(
                (sample) => sample.template === template && sample.visualStyle === style,
              )}
              canManage={canManage}
              busy={busy === key}
              onRender={() =>
                void act(key, () => smService.requestSample(projectId, template, style))
              }
            />
          );
        })}
      </div>
    </>
  );
}
