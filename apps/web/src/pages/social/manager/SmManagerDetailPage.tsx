import {
  PERMISSIONS,
  PM_JOB_KIND_LABELS,
  SM_LANGUAGE_LABELS,
  SM_LANGUAGES,
  type SmLanguage,
  type SmMandateDetailResponse,
} from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { ActionMenu } from '../../../components/ui/ActionMenu';
import { Button } from '../../../components/ui/Button';
import { Alert, Card } from '../../../components/ui/feedback';
import { SelectField, TextField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { notifyPmHqChanged } from '../../../hooks/use-pm-inbox-count';
import { errorMessage } from '../../../lib/errors';
import * as smService from '../../../services/pm-social.service';
import { MandateCard } from '../../pm-hq/delegation-panel';
import { jobText } from '../../pm-hq/pm-ui';
import { CampaignStatusBadge, formatDay, nextWeekWib, tomorrowWib } from './sm-ui';
import { AccountPicker } from '../accounts/AccountPicker';
import { ContentCalendar } from './ContentCalendar';
import { ContentPanel } from './content-review';
import { productionStatus } from './production-status';
import { EvaluationPanel } from './evaluation-panel';
import { StrategyPanel } from './strategy-panel';
import { VideoPanel } from './video-panel';

const POLL_MS = 5_000;

const BackLink = () => (
  <Link
    to="/social/manager"
    className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
  >
    <Icon name="chevronLeft" className="size-4" /> Social Media Manager AIgent
  </Link>
);

/** Step 1 of a campaign: content language, start date and (optionally) the account. */
function StartForm({
  projectId,
  busy,
  onStart,
}: {
  projectId: string;
  busy: boolean;
  onStart: (input: { accountId: string | null; language: SmLanguage; startDate: string }) => void;
}) {
  const [accountId, setAccountId] = useState('');
  const [language, setLanguage] = useState<SmLanguage>('id');
  const [startDate, setStartDate] = useState(nextWeekWib);
  const load = useCallback(
    (signal: AbortSignal) => smService.listAccounts(projectId, signal),
    [projectId],
  );

  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="font-semibold text-slate-900">Mulai campaign</h2>
        <p className="text-sm text-slate-600">
          Pilih bahasa konten dan hari pertama campaign. AI lalu meriset dan menyusun strategi serta
          kalender konten untuk anda setujui. Akun Instagram boleh dipilih nanti, tapi produksi baru
          berjalan setelah akunnya dipasang.
        </p>
      </div>
      <AccountPicker
        load={load}
        value={accountId}
        onChange={setAccountId}
        blockBusy
        label="Akun Instagram (opsional)"
        placeholder="Pilih nanti"
        hint="Satu akun hanya bisa dipakai satu campaign atau jadwal Publisher yang aktif."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="Bahasa konten"
          value={language}
          onChange={(e) => setLanguage(e.target.value as SmLanguage)}
          hint="Bahasa naskah, teks di layar, caption, dan suara narasi."
        >
          {SM_LANGUAGES.map((key) => (
            <option key={key} value={key}>
              {SM_LANGUAGE_LABELS[key]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Hari pertama campaign"
          type="date"
          min={tomorrowWib()}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          hint="Disarankan ±1 minggu lagi, supaya konten minggu pertama sempat diproduksi dan direview."
        />
      </div>
      <div className="flex justify-end">
        <Button
          onClick={() => onStart({ accountId: accountId || null, language, startDate })}
          disabled={!startDate}
          loading={busy}
        >
          <Icon name="sparkles" className="size-4" /> Mulai & susun strategi
        </Button>
      </div>
    </Card>
  );
}

/** Attach or change the campaign's account; with a calendar, optionally move day 1. */
function AccountForm({
  projectId,
  currentAccountId,
  currentStart,
  withDate,
  busy,
  submitLabel,
  onSubmit,
}: {
  projectId: string;
  currentAccountId: string | null;
  currentStart: string;
  withDate: boolean;
  busy: boolean;
  submitLabel: string;
  onSubmit: (input: { accountId: string; startDate?: string }) => void;
}) {
  const [accountId, setAccountId] = useState(currentAccountId ?? '');
  const [startDate, setStartDate] = useState(currentStart);
  const load = useCallback(
    (signal: AbortSignal) => smService.listAccounts(projectId, signal),
    [projectId],
  );
  return (
    <div className="space-y-3">
      <AccountPicker load={load} value={accountId} onChange={setAccountId} blockBusy />
      {withDate && (
        <TextField
          label="Hari pertama campaign"
          type="date"
          min={tomorrowWib()}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          hint={`Sekarang ${formatDay(currentStart)}. Mengubahnya menggeser seluruh kalender konten.`}
        />
      )}
      <div className="flex justify-end">
        <Button
          onClick={() =>
            onSubmit({
              accountId,
              ...(withDate && startDate !== currentStart ? { startDate } : {}),
            })
          }
          disabled={!accountId}
          loading={busy}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

export function SmManagerDetailPage() {
  const { projectId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.SOCIAL_MANAGER_MANAGE);

  const [detail, setDetail] = useState<SmMandateDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [strategyOpen, setStrategyOpen] = useState(() => searchParams.get('buka') === 'strategi');
  const [mandateOpen, setMandateOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [contentId, setContentId] = useState<string | null>(() => searchParams.get('konten'));

  // The Inbox link is used once; drop it so a refresh does not reopen it.
  useEffect(() => {
    if (searchParams.has('buka')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setDetail(await smService.getMandate(projectId, signal));
        setLoadError(null);
      } catch (error) {
        if (!signal?.aborted) setLoadError(errorMessage(error));
      }
    },
    [projectId],
  );

  useEffect(() => {
    const controller = new AbortController();
    smService
      .getMandate(projectId, controller.signal)
      .then((next) => {
        setDetail(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [projectId]);

  const polling =
    detail !== null &&
    (detail.activeJob !== null ||
      (detail.campaign?.status === 'strategy_drafting' && detail.failure === null) ||
      detail.samples.some((sample) => sample.status === 'queued' || sample.status === 'running') ||
      detail.contents.some((c) => ['scripting', 'rendering', 'publishing'].includes(c.status)));
  useEffect(() => {
    if (!polling) return;
    const controller = new AbortController();
    const timer = setInterval(() => void reload(controller.signal), POLL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [polling, reload]);

  const act = async (key: string, action: () => Promise<SmMandateDetailResponse>) => {
    setActionError(null);
    setBusy(key);
    try {
      setDetail(await action());
      notifyPmHqChanged();
      return true;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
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

  const { project, mandate, campaign, strategies, contents } = detail;
  const open = campaign && campaign.status !== 'cancelled' ? campaign : null;
  const pending = strategies.find((s) => s.status === 'pending');
  const approved = strategies.find((s) => s.status === 'approved');
  const projectRunning = project.status === 'running';
  const active =
    open !== null &&
    ['strategy_drafting', 'strategy_review', 'waiting_account', 'running'].includes(open.status);
  const planned = contents.filter((item) => item.status === 'planned');
  const selected = contents.find((item) => item.id === contentId) ?? null;
  const count = (...statuses: string[]) =>
    contents.filter((item) => statuses.includes(item.status)).length;
  const produceFailed = detail.failure?.kind === 'sm_produce' ? detail.failure : null;
  const waitingFor = detail.prerequisites.filter((task) => !task.resolved);

  const step = (() => {
    if (!open) {
      if (!projectRunning)
        return (
          <Alert variant="info">
            Campaign hanya bisa dimulai saat project sedang berjalan di PM HQ.
          </Alert>
        );
      return (
        <>
          {campaign?.status === 'cancelled' && (
            <Alert variant="warning">
              Campaign sebelumnya dibatalkan. Anda bisa memulai campaign baru untuk mandat ini.
            </Alert>
          )}
          {waitingFor.length > 0 ? (
            <Card className="space-y-2 p-4">
              <p className="text-sm font-semibold text-slate-900">Menunggu tugas project selesai</p>
              <p className="text-xs text-slate-600">
                Mandat ini membutuhkan hasil tugas berikut. Campaign bisa dimulai setelah semuanya
                selesai; catatan dan hasilnya otomatis dipakai saat strategi disusun.
              </p>
              <ul className="space-y-1 text-sm">
                {detail.prerequisites.map((task) => (
                  <li key={task.ref} className="flex items-center gap-2">
                    <Icon
                      name={task.resolved ? 'check' : 'calendar'}
                      className={
                        task.resolved ? 'size-4 text-emerald-600' : 'size-4 text-slate-400'
                      }
                    />
                    <span
                      className={task.resolved ? 'text-slate-500 line-through' : 'text-slate-800'}
                    >
                      {task.ref} · {task.title}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                to={`/pm-hq/projects/${project.id}`}
                className="inline-block text-xs font-medium text-primary-700 hover:underline"
              >
                Buka tugas di PM HQ →
              </Link>
            </Card>
          ) : canManage ? (
            <StartForm
              projectId={projectId}
              busy={busy === 'start'}
              onStart={(input) =>
                void act('start', () => smService.startCampaign(projectId, input))
              }
            />
          ) : (
            <Alert variant="info">Campaign belum dimulai.</Alert>
          )}
        </>
      );
    }
    if (open.status === 'strategy_drafting') {
      if (detail.failure)
        return (
          <Alert>
            {PM_JOB_KIND_LABELS.sm_strategy} gagal: {detail.failure.message}
            {canManage && (
              <div className="mt-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void act('retry', () => smService.retryStrategy(projectId))}
                  loading={busy === 'retry'}
                >
                  <Icon name="refresh" className="size-4" /> Coba lagi
                </Button>
              </div>
            )}
          </Alert>
        );
      return (
        <Card className="flex items-center gap-3 p-4">
          <Spinner className="size-5 text-violet-600" />
          <div>
            <p className="text-sm font-medium text-slate-900">
              {detail.activeJob ? jobText(detail.activeJob) : `${PM_JOB_KIND_LABELS.sm_strategy}…`}
            </p>
            <p className="text-xs text-slate-500">
              Riset dan penyusunan kalender bisa makan beberapa menit. Halaman ini diperbarui
              otomatis; hasilnya masuk ke Inbox Keputusan.
            </p>
          </div>
        </Card>
      );
    }
    if (open.status === 'strategy_review' && pending)
      return (
        <Card className="flex flex-col gap-3 border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-amber-900">
              Strategi & kalender v{pending.version} menunggu persetujuan anda
            </p>
            <p className="text-xs text-amber-800">
              {pending.content.contents.length} konten · arah campaign, pilar, dan topik setiap
              konten. Setujui, ubah, atau minta AI merevisi.
            </p>
          </div>
          <Button onClick={() => setStrategyOpen(true)}>
            <Icon name="eye" className="size-4" /> Review sekarang
          </Button>
        </Card>
      );
    if (open.status === 'waiting_account')
      return (
        <Card className="space-y-3 border-amber-200 bg-amber-50 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Strategi disetujui · menunggu akun Instagram
              </p>
              <p className="text-xs text-amber-800">
                {planned.length} konten sudah terjadwal di kalender. Pilih akun dan pastikan hari
                pertama campaign masih ke depan; produksi berjalan setelah akun dipasang.
              </p>
            </div>
            {approved && (
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                onClick={() => setStrategyOpen(true)}
              >
                Lihat strategi
              </Button>
            )}
          </div>
          {canManage && (
            <AccountForm
              projectId={projectId}
              currentAccountId={null}
              currentStart={open.startDate}
              withDate
              busy={busy === 'account'}
              submitLabel="Pasang akun & jalankan"
              onSubmit={(input) =>
                void act('account', () => smService.attachAccount(projectId, input))
              }
            />
          )}
        </Card>
      );
    if (open.status === 'running' || open.status === 'completed')
      return (
        <Card className="space-y-3 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {open.status === 'completed' ? 'Selesai' : 'Berjalan'} · {count('published')} tayang
                · {count('planned', 'scripting', 'rendering', 'review', 'approved')} dalam proses
                {count('review') > 0 && ` · ${count('review')} perlu ditinjau`}
                {count('postponed', 'failed') > 0 &&
                  ` · ${count('postponed', 'failed')} perlu keputusan`}
              </p>
              <p className="text-xs text-slate-500">
                {open.status === 'completed'
                  ? 'Campaign selesai dan laporannya sudah dikirim ke PM HQ.'
                  : 'Naskah ditulis sekitar seminggu sebelum jadwal, video dibuat malam hari, lalu masuk Inbox untuk ditinjau. Yang belum disetujui 30 menit sebelum jadwal ditunda, tidak diunggah.'}
              </p>
            </div>
            {approved && (
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                onClick={() => setStrategyOpen(true)}
              >
                Lihat strategi
              </Button>
            )}
          </div>
        </Card>
      );
    return null;
  })();

  return (
    <>
      <BackLink />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{project.title}</h1>
            <CampaignStatusBadge status={open?.status ?? null} />
          </div>
          <p className="mt-1 text-sm text-slate-600">{project.goal}</p>
          {open && (
            <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>
                Akun: {open.accountUsername ? `@${open.accountUsername}` : 'belum dipilih'}
                {canManage && active && open.status !== 'waiting_account' && (
                  <button
                    type="button"
                    className="ml-1 font-medium text-primary-700 hover:underline"
                    onClick={() => setAccountOpen(true)}
                  >
                    {open.accountId ? 'Ganti' : 'Pilih'}
                  </button>
                )}
              </span>
              <span>Bahasa: {SM_LANGUAGE_LABELS[open.language]}</span>
              <span>Mulai: {formatDay(open.startDate)}</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
          <ActionMenu
            items={[
              {
                label: 'Mandat dari HQ',
                icon: 'inbox',
                onSelect: () => setMandateOpen(true),
              },
              {
                label: 'Project di PM HQ',
                icon: 'briefcase',
                onSelect: () => navigate(`/pm-hq/projects/${project.id}`),
              },
              ...(canManage && active
                ? [
                    {
                      label: 'Batalkan campaign',
                      icon: 'close' as const,
                      danger: true,
                      onSelect: () => setConfirmCancel(true),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </div>

      {actionError && <Alert className="mb-4">{actionError}</Alert>}
      <div className="space-y-5">
        {step}

        {produceFailed && (
          <Alert variant="warning">
            {PM_JOB_KIND_LABELS.sm_produce} gagal: {produceFailed.message} Dicoba lagi otomatis
            {produceFailed.retryAt
              ? ` sekitar pukul ${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(produceFailed.retryAt))} WIB.`
              : ' dalam 1 jam.'}
            {canManage && projectRunning && (
              <div className="mt-2">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy === 'retry'}
                  onClick={() => void act('retry', () => smService.retryProduce(projectId))}
                >
                  <Icon name="refresh" className="size-4" /> Coba lagi sekarang
                </Button>
              </div>
            )}
          </Alert>
        )}

        {open?.status === 'waiting_account' && planned.length > 0 && (
          <Card className="p-4">
            <h2 className="mb-3 font-semibold text-slate-900">Kalender konten</h2>
            <ContentCalendar items={planned} />
          </Card>
        )}

        {(open?.status === 'running' || open?.status === 'completed') && contents.length > 0 && (
          <Card className="p-4">
            <h2 className="font-semibold text-slate-900">Konten</h2>
            <p className="mb-3 text-sm text-slate-500">
              Klik konten untuk melihat video & naskah, menyetujui, atau meminta revisi.
            </p>
            <ContentCalendar
              items={contents}
              onSelect={(item) => setContentId(item.id)}
              productionOf={(item) => productionStatus(item, detail)}
            />
          </Card>
        )}

        <EvaluationPanel evaluations={detail.evaluations} />

        {open &&
          (open.status === 'running' ||
            open.status === 'waiting_account' ||
            open.status === 'strategy_review') && (
            <VideoPanel
              projectId={projectId}
              campaign={open}
              samples={detail.samples}
              themes={detail.themes}
              themeJob={detail.themeJob}
              canManage={canManage && projectRunning}
              busy={busy}
              act={act}
            />
          )}
      </div>

      <Modal
        open={strategyOpen && strategies.length > 0 && open !== null}
        onClose={() => setStrategyOpen(false)}
        title="Strategi & kalender campaign"
        size="xl"
        busy={busy === 'strategy'}
      >
        {open && (
          <StrategyPanel
            strategies={strategies}
            startDate={open.startDate}
            actions={
              !canManage || !projectRunning
                ? null
                : open.status === 'strategy_review'
                  ? 'review'
                  : open.status === 'waiting_account'
                    ? 'amend'
                    : null
            }
            onEdit={(content) =>
              void act('strategy', () => smService.editStrategy(projectId, content)).then(
                (ok) => ok && setStrategyOpen(false),
              )
            }
            busy={busy === 'strategy'}
            onApprove={(content) =>
              void act('strategy', () =>
                smService.approveStrategy(projectId, content ? { content } : {}),
              ).then((ok) => ok && setStrategyOpen(false))
            }
            onRevise={(note) =>
              void act('strategy', () => smService.reviseStrategy(projectId, note)).then(
                (ok) => ok && setStrategyOpen(false),
              )
            }
          />
        )}
        {actionError && <Alert className="mt-3">{actionError}</Alert>}
      </Modal>

      <Modal
        open={selected !== null}
        onClose={() => setContentId(null)}
        title={selected ? `${selected.ref} · ${selected.title}` : ''}
        size="xl"
        busy={busy === 'content'}
      >
        {selected && (
          <ContentPanel
            key={`${selected.id}:${selected.status}:${selected.render?.id ?? ''}`}
            projectId={projectId}
            content={selected}
            canManage={canManage && projectRunning && open?.status === 'running'}
            busy={busy}
            act={act}
            onDone={() => setContentId(null)}
            production={productionStatus(selected, detail)}
          />
        )}
        {actionError && <Alert className="mt-3">{actionError}</Alert>}
      </Modal>

      <Modal
        open={accountOpen && open !== null}
        onClose={() => setAccountOpen(false)}
        title={open?.accountId ? 'Ganti akun Instagram' : 'Pilih akun Instagram'}
        size="lg"
        busy={busy === 'account'}
      >
        {open && (
          <AccountForm
            projectId={projectId}
            currentAccountId={open.accountId}
            currentStart={open.startDate}
            withDate={open.status === 'running'}
            busy={busy === 'account'}
            submitLabel="Simpan akun"
            onSubmit={(input) =>
              void act('account', () => smService.attachAccount(projectId, input)).then(
                (ok) => ok && setAccountOpen(false),
              )
            }
          />
        )}
        {actionError && <Alert className="mt-3">{actionError}</Alert>}
      </Modal>

      <Modal
        open={mandateOpen}
        onClose={() => setMandateOpen(false)}
        title="Mandat dari HQ"
        size="lg"
      >
        <MandateCard mandate={mandate} />
      </Modal>

      <ConfirmDialog
        open={confirmCancel}
        title="Batalkan campaign?"
        message="Strategi dan kalender yang belum berjalan dihentikan, dan akun Instagram-nya dilepas supaya bisa dipakai campaign lain. Mandatnya tetap ada; anda bisa memulai campaign baru."
        confirmLabel="Batalkan campaign"
        loading={busy === 'cancel'}
        error={actionError}
        onConfirm={() =>
          void act('cancel', () => smService.cancelCampaign(projectId)).then(
            (ok) => ok && setConfirmCancel(false),
          )
        }
        onClose={() => setConfirmCancel(false)}
      />
    </>
  );
}
