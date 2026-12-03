import {
  PERMISSIONS,
  PM_JOB_KIND_LABELS,
  SM_LANGUAGE_LABELS,
  SM_LANGUAGES,
  type SmAccountOptionDto,
  type SmLanguage,
  type SmMandateDetailResponse,
} from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge, Card } from '../../../components/ui/feedback';
import { SelectField, TextField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { notifyPmHqChanged } from '../../../hooks/use-pm-inbox-count';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as smService from '../../../services/pm-social.service';
import { MandateCard } from '../../pm-hq/delegation-panel';
import { jobText } from '../../pm-hq/pm-ui';
import {
  CampaignStatusBadge,
  formatDay,
  formatWib,
  nextWeekWib,
  templateLabel,
  tomorrowWib,
} from './sm-ui';
import { StrategyPanel } from './strategy-panel';

const POLL_MS = 5_000;

const BackLink = () => (
  <Link
    to="/social/manager"
    className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
  >
    <Icon name="chevronLeft" className="size-4" /> Social Media Manager AIgent
  </Link>
);

function accountLabel(account: SmAccountOptionDto): string {
  const name = account.username ? `@${account.username}` : 'Akun tanpa nama';
  const note = account.lockedBy
    ? ` — dipakai campaign "${account.lockedBy.projectTitle}"${account.lockedBy.until ? ` s.d. ${formatDateTime(account.lockedBy.until)}` : ''}`
    : account.accountStatus !== 'connected'
      ? ' — perlu dihubungkan ulang'
      : '';
  return `${name} (Ide #${account.ideaNumber} ${account.title})${note}`;
}

const usable = (account: SmAccountOptionDto) =>
  !account.lockedBy && account.accountStatus === 'connected';

/** Step 1 of a campaign: account, content language and start date. */
function StartForm({
  busy,
  onStart,
}: {
  busy: boolean;
  onStart: (input: { publisherBatchId: string; language: SmLanguage; startDate: string }) => void;
}) {
  const [accounts, setAccounts] = useState<SmAccountOptionDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [batchId, setBatchId] = useState('');
  const [language, setLanguage] = useState<SmLanguage>('id');
  const [startDate, setStartDate] = useState(nextWeekWib);

  useEffect(() => {
    const controller = new AbortController();
    smService
      .listAccounts(controller.signal)
      .then((items) => setAccounts(items.filter((item) => !item.archived)))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="font-semibold text-slate-900">Mulai campaign</h2>
        <p className="text-sm text-slate-600">
          Pilih akun Instagram yang dipakai, bahasa kontennya, dan hari pertama campaign. Setelah
          itu AI meriset lalu menyusun strategi dan kalender konten untuk anda setujui.
        </p>
      </div>
      {loadError && <Alert>{loadError}</Alert>}
      {!accounts && !loadError && <Spinner className="size-5 text-slate-400" />}
      {accounts && (
        <>
          {accounts.length === 0 ? (
            <Alert variant="info">
              Belum ada akun Instagram yang terhubung. Buat ide di{' '}
              <Link to="/social/publisher" className="font-medium underline">
                Publisher AIgent
              </Link>{' '}
              lalu hubungkan akun Instagram-nya, kemudian kembali ke sini.
            </Alert>
          ) : (
            <SelectField
              label="Akun Instagram"
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              hint={
                <>
                  Satu akun hanya untuk satu campaign aktif. Akun baru? Hubungkan dulu lewat ide di{' '}
                  <Link to="/social/publisher" className="underline">
                    Publisher AIgent
                  </Link>
                  .
                </>
              }
            >
              <option value="">Pilih akun…</option>
              {accounts.map((account) => (
                <option key={account.batchId} value={account.batchId} disabled={!usable(account)}>
                  {accountLabel(account)}
                </option>
              ))}
            </SelectField>
          )}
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
              onClick={() => onStart({ publisherBatchId: batchId, language, startDate })}
              disabled={!batchId || !startDate}
              loading={busy}
            >
              <Icon name="sparkles" className="size-4" /> Mulai & susun strategi
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

export function SmManagerDetailPage() {
  const { projectId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.PM_HQ_MANAGE);

  const [detail, setDetail] = useState<SmMandateDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [strategyOpen, setStrategyOpen] = useState(() => searchParams.get('buka') === 'strategi');
  const [mandateOpen, setMandateOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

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
      (detail.campaign?.status === 'strategy_drafting' && detail.failure === null));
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
    open !== null && ['strategy_drafting', 'strategy_review', 'running'].includes(open.status);
  const planned = contents.filter((item) => item.status === 'planned');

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
          {canManage ? (
            <StartForm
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
    if (open.status === 'running')
      return (
        <Card className="space-y-3 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Berjalan · {planned.length} konten terjadwal
              </p>
              <p className="text-xs text-slate-500">
                Strategi disetujui. Produksi konten (naskah, video, review sebelum tayang) akan
                berjalan otomatis sesuai kalender — fitur ini menyusul di langkah berikutnya.
              </p>
            </div>
            {approved && (
              <Button variant="secondary" size="sm" onClick={() => setStrategyOpen(true)}>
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
              <span>Akun: {open.accountUsername ? `@${open.accountUsername}` : '—'}</span>
              <span>Bahasa: {SM_LANGUAGE_LABELS[open.language]}</span>
              <span>Mulai: {formatDay(open.startDate)}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setMandateOpen(true)}>
            Mandat dari HQ
          </Button>
          <Link to={`/pm-hq/projects/${project.id}`}>
            <Button variant="ghost" size="sm">
              Project di PM HQ <Icon name="external" className="size-4" />
            </Button>
          </Link>
          {canManage && active && (
            <Button variant="dangerGhost" size="sm" onClick={() => setConfirmCancel(true)}>
              Batalkan campaign
            </Button>
          )}
        </div>
      </div>

      {actionError && <Alert className="mb-4">{actionError}</Alert>}
      <div className="space-y-5">
        {step}

        {open?.status === 'running' && planned.length > 0 && (
          <Card className="p-4">
            <h2 className="mb-3 font-semibold text-slate-900">Kalender konten</h2>
            <ul className="divide-y divide-slate-100">
              {planned.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-1 py-2.5 text-sm sm:flex-row sm:gap-4"
                >
                  <span className="w-44 shrink-0 text-xs text-slate-500">
                    {item.ref} · {formatWib(item.scheduledAt)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900">{item.title}</span>
                    <span className="block text-slate-600">{item.summary}</span>
                  </span>
                  <span className="flex shrink-0 flex-wrap gap-1">
                    <Badge color="violet">{item.pillar}</Badge>
                    <Badge color="gray">{templateLabel(item.template)}</Badge>
                    {item.ownerEdited && <Badge color="amber">Diubah anda</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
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
            canReview={canManage && open.status === 'strategy_review' && projectRunning}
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

      <Modal open={mandateOpen} onClose={() => setMandateOpen(false)} title="Mandat dari HQ">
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
