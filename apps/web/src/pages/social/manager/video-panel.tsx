/**
 * "Pengaturan video": the campaign's narration voice (Edge TTS, filtered by the campaign
 * language, or typed manually), a "Coba dengar" preview, the look (color palette,
 * backsound), and a sample video per template and visual style so the owner can judge
 * them before production starts.
 */
import {
  SM_PALETTE_COLORS,
  SM_PALETTES,
  SM_TEMPLATE_INFO,
  SM_TEMPLATES,
  SM_VISUAL_STYLE_INFO,
  SM_VISUAL_STYLES,
  type SmCampaignDto,
  type SmMandateDetailResponse,
  type SmPalette,
  type SmRenderDto,
  type SmTemplate,
  type SmVideoSettings,
  type SmVisualStyle,
  type SmVoiceDto,
} from '@ai-preneur/shared';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge, Card } from '../../../components/ui/feedback';
import { SelectField, TextField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import * as smService from '../../../services/pm-social.service';

const MANUAL = '__manual__';

function voiceLabel(voice: SmVoiceDto): string {
  const name = voice.shortName
    .split('-')
    .slice(2)
    .join('-')
    .replace(/Neural$/, '');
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

function LookSettings({
  campaign,
  canManage,
  busy,
  onSave,
}: {
  campaign: SmCampaignDto;
  canManage: boolean;
  busy: boolean;
  onSave: (settings: SmVideoSettings) => void;
}) {
  const [palette, setPalette] = useState<SmPalette>(campaign.palette);
  const [music, setMusic] = useState(campaign.music);
  const dirty = palette !== campaign.palette || music !== campaign.music;
  return (
    <div className="mt-5 space-y-3">
      <h3 className="text-sm font-semibold text-slate-800">Tampilan & suara latar</h3>
      <div>
        <p className="mb-1.5 text-sm text-slate-700">Palet warna</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Palet warna">
          {SM_PALETTES.map((key) => {
            const colors = SM_PALETTE_COLORS[key];
            const selected = key === palette;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!canManage}
                onClick={() => setPalette(key)}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${
                  selected
                    ? 'border-primary-500 ring-2 ring-primary-200'
                    : 'border-slate-200 hover:border-slate-300'
                } disabled:cursor-not-allowed`}
              >
                <span
                  className="relative size-6 overflow-hidden rounded-full"
                  style={{ background: `linear-gradient(135deg, ${colors.from}, ${colors.to})` }}
                >
                  <span
                    className="absolute right-0 bottom-0 size-2.5 rounded-full"
                    style={{ background: colors.accent }}
                  />
                </span>
                {colors.label}
              </button>
            );
          })}
        </div>
      </div>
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
          loading={busy}
          disabled={!dirty}
          onClick={() => onSave({ palette, music })}
        >
          Simpan tampilan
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

export function VideoPanel({
  projectId,
  campaign,
  samples,
  canManage,
  busy,
  act,
}: {
  projectId: string;
  campaign: SmCampaignDto;
  samples: SmRenderDto[];
  canManage: boolean;
  busy: string | null;
  act: (key: string, action: () => Promise<SmMandateDetailResponse>) => Promise<boolean>;
}) {
  return (
    <Card className="p-4">
      <h2 className="font-semibold text-slate-900">Pengaturan video</h2>
      <p className="mb-4 text-sm text-slate-500">
        Suara, palet warna, dan musik latar dipakai untuk semua video campaign ini (gaya visual
        dipilih AI per konten dan bisa anda ubah saat meninjau). Buat contoh video untuk menilainya;
        render berjalan satu per satu di server, jadi bisa butuh beberapa menit.
      </p>
      <VoiceSettings
        key={`${campaign.voice}|${campaign.voiceRate}|${campaign.voicePitch}`}
        campaign={campaign}
        canManage={canManage}
        busy={busy === 'voice'}
        onSave={(settings) => void act('voice', () => smService.setVoice(projectId, settings))}
      />
      <LookSettings
        key={`${campaign.palette}|${campaign.music}`}
        campaign={campaign}
        canManage={canManage}
        busy={busy === 'look'}
        onSave={(settings) =>
          void act('look', () => smService.setVideoSettings(projectId, settings))
        }
      />
      <SampleList
        projectId={projectId}
        samples={samples}
        canManage={canManage}
        busy={busy}
        act={act}
      />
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
      <div className="mt-5 mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">Contoh video</h3>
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
