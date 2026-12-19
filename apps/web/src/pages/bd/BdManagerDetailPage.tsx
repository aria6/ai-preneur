import {
  BD_CAPITAL_VERSION_LABELS,
  BD_CAPITAL_VERSIONS,
  BD_EDITABLE_STAGES,
  BD_STAGE_LABELS,
  BD_STAGES,
  PERMISSIONS,
  type BdCaseDto,
  type BdEditableStage,
  type BdMandateDetailResponse,
  type BdStage,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, Card, EmptyState } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { cn } from '../../lib/cn';
import { formatDateTime } from '../../lib/format';
import * as bdService from '../../services/pm-bd.service';
import { MandateCard } from '../pm-hq/delegation-panel';
import { jobText, ReviseForm } from '../pm-hq/pm-ui';
import { CaseStatusBadge, monthText, rupiah, StageStepper, Stat, VerdictBadge } from './bd-ui';
import { CapitalEditor, ModelEditor, PricingEditor, ProjectionEditor } from './stage-editors';
import {
  CapitalView,
  ConclusionView,
  CriteriaList,
  ModelView,
  PricingView,
  ProjectionView,
} from './stage-views';
import { useBdMandate } from './use-bd-mandate';

const STAGE_HINTS: Record<BdStage, string> = {
  model: 'Value proposition, siapa yang membayar, produk, saluran jual',
  capital: 'Peralatan, biaya bulanan, peluncuran — versi Minimal & Ideal',
  pricing: 'HPP per unit, harga 3 tingkat, margin, harga kompetitor',
  projection: 'Penjualan 24 bulan, 3 skenario, BEP & balik modal',
  conclusion: 'Lanjut / Ubah / Stop, risiko, langkah berikutnya',
};

type StageState = 'approved' | 'review' | 'drafting' | 'pending';

function stageState(row: BdCaseDto, stage: BdStage): StageState {
  if (row.status === 'completed') return 'approved';
  const current = BD_STAGES.indexOf(row.stage);
  const index = BD_STAGES.indexOf(stage);
  if (index < current) return 'approved';
  if (index > current || row.status === 'cancelled') return 'pending';
  return row.status === 'review' ? 'review' : 'drafting';
}

const STATE_BADGE: Record<
  StageState,
  { text: string; color: 'green' | 'amber' | 'violet' | 'gray' }
> = {
  approved: { text: 'Disetujui', color: 'green' },
  review: { text: 'Menunggu review', color: 'amber' },
  drafting: { text: 'Disusun AI', color: 'violet' },
  pending: { text: 'Belum', color: 'gray' },
};

const hasContent = (row: BdCaseDto, stage: BdStage) => row[stage] !== null;

// ---- Stage modal -------------------------------------------------------------------------

function StageBody({ row, stage }: { row: BdCaseDto; stage: BdStage }) {
  if (stage === 'model' && row.model) return <ModelView model={row.model} />;
  if (stage === 'capital' && row.capital)
    return <CapitalView capital={row.capital} calc={row.calc} version={row.capitalVersion} />;
  if (stage === 'pricing' && row.pricing)
    return <PricingView pricing={row.pricing} calc={row.calc} />;
  if (stage === 'projection' && row.projection)
    return <ProjectionView projection={row.projection} calc={row.calc} />;
  if (stage === 'conclusion' && row.conclusion)
    return <ConclusionView conclusion={row.conclusion} calc={row.calc} />;
  return <p className="text-sm text-slate-500">Tahap ini belum disusun.</p>;
}

function StageEditor({
  stage,
  draft,
  setDraft,
}: {
  stage: BdStage;
  draft: unknown;
  setDraft: (next: unknown) => void;
}) {
  if (stage === 'model') return <ModelEditor value={draft as never} onChange={setDraft} />;
  if (stage === 'capital') return <CapitalEditor value={draft as never} onChange={setDraft} />;
  if (stage === 'pricing') return <PricingEditor value={draft as never} onChange={setDraft} />;
  if (stage === 'projection')
    return <ProjectionEditor value={draft as never} onChange={setDraft} />;
  return null;
}

const isEditable = (stage: BdStage): stage is BdEditableStage =>
  (BD_EDITABLE_STAGES as readonly string[]).includes(stage);

function StageModal({
  detail,
  stage,
  canManage,
  busy,
  error,
  onClose,
  onApprove,
  onRevise,
  onSave,
}: {
  detail: BdMandateDetailResponse;
  stage: BdStage | null;
  canManage: boolean;
  busy: string | null;
  error: string | null;
  onClose: () => void;
  onApprove: (stage: BdStage, content?: unknown) => Promise<boolean>;
  onRevise: (note: string) => Promise<boolean>;
  onSave: (stage: BdEditableStage, content: unknown) => Promise<boolean>;
}) {
  const row = detail.caseDetail;
  const [mode, setMode] = useState<'view' | 'edit' | 'revise'>('view');
  const [draft, setDraft] = useState<unknown>(null);
  if (!row || !stage) return null;

  const state = stageState(row, stage);
  const running = detail.project.status === 'running';
  const inReview = state === 'review' && canManage && running;
  // Numbers of an approved stage can change while the AI is not working on the case.
  const canEditNumbers =
    canManage && running && state === 'approved' && isEditable(stage) && row.status !== 'drafting';
  const canEditInReview = inReview && stage !== 'conclusion';
  const startEdit = () => {
    setDraft(structuredClone(row[stage]));
    setMode('edit');
  };

  let footer: React.ReactNode = null;
  if (mode === 'edit')
    footer = (
      <>
        <Button variant="secondary" onClick={() => setMode('view')} disabled={busy !== null}>
          Batal
        </Button>
        {inReview ? (
          <Button
            loading={busy === 'approve'}
            disabled={busy !== null}
            onClick={() => void onApprove(stage, draft).then((ok) => ok && onClose())}
          >
            Simpan & setujui
          </Button>
        ) : (
          <Button
            loading={busy === 'save'}
            disabled={busy !== null}
            onClick={() =>
              isEditable(stage) && void onSave(stage, draft).then((ok) => ok && setMode('view'))
            }
          >
            Simpan & hitung ulang
          </Button>
        )}
      </>
    );
  else if (mode === 'view' && inReview)
    footer = (
      <>
        <Button variant="secondary" onClick={() => setMode('revise')} disabled={busy !== null}>
          Minta revisi
        </Button>
        {canEditInReview && (
          <Button variant="secondary" onClick={startEdit} disabled={busy !== null}>
            <Icon name="edit" className="size-4" /> Ubah lalu setujui
          </Button>
        )}
        <Button
          loading={busy === 'approve'}
          disabled={busy !== null}
          onClick={() => void onApprove(stage).then((ok) => ok && onClose())}
        >
          <Icon name="check" className="size-4" /> Setujui
        </Button>
      </>
    );
  else if (mode === 'view' && canEditNumbers)
    footer = (
      <Button variant="secondary" onClick={startEdit}>
        <Icon name="edit" className="size-4" /> Ubah angka
      </Button>
    );

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      busy={busy !== null}
      title={BD_STAGE_LABELS[stage]}
      description={
        state === 'review'
          ? 'Disusun AI — menunggu review anda'
          : state === 'approved'
            ? 'Sudah disetujui'
            : undefined
      }
      footer={footer}
    >
      {error && <Alert className="mb-4">{error}</Alert>}
      {mode === 'edit' ? (
        <>
          {canEditNumbers && (
            <Alert variant="info" className="mb-4">
              Semua total dihitung ulang setelah disimpan.
              {row.conclusion && ' Kesimpulan bisa anda perbarui setelahnya.'}
            </Alert>
          )}
          <StageEditor stage={stage} draft={draft} setDraft={setDraft} />
        </>
      ) : (
        <>
          {mode === 'revise' && (
            <div className="mb-4">
              <ReviseForm
                busy={busy === 'revise'}
                hint="AI menyusun ulang tahap ini sesuai catatan anda."
                onCancel={() => setMode('view')}
                onSubmit={(note) => void onRevise(note).then((ok) => ok && onClose())}
              />
            </div>
          )}
          <StageBody row={row} stage={stage} />
        </>
      )}
    </Modal>
  );
}

// ---- Summary -----------------------------------------------------------------------------

function CaseSummary({
  row,
  canSwitch,
  busy,
  onVersion,
}: {
  row: BdCaseDto;
  canSwitch: boolean;
  busy: boolean;
  onVersion: (version: BdCaseDto['capitalVersion']) => void;
}) {
  const { calc } = row;
  const settledCapital = stageState(row, 'capital') === 'approved' && calc.capital;
  const normal =
    stageState(row, 'projection') === 'approved'
      ? calc.scenarios?.find((s) => s.scenario === 'normal')
      : undefined;
  const conclusion = stageState(row, 'conclusion') === 'approved' ? row.conclusion : null;
  if (!settledCapital && !conclusion)
    return (
      <Card className="p-5 text-sm text-slate-500">
        Ringkasan angka muncul di sini setelah tahap Kebutuhan Modal disetujui.
      </Card>
    );
  return (
    <Card className="space-y-4 p-5">
      {conclusion && (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <h2 className="font-semibold text-slate-900">Kesimpulan</h2>
            <VerdictBadge verdict={conclusion.verdict} />
          </div>
          <p className="text-sm whitespace-pre-line text-slate-700">{conclusion.summary}</p>
        </div>
      )}
      {settledCapital && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Angka kunci</h2>
            <div
              className="flex rounded-lg border border-slate-300 bg-white p-0.5"
              role="group"
              aria-label="Versi modal untuk proyeksi"
            >
              {BD_CAPITAL_VERSIONS.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={row.capitalVersion === v}
                  disabled={!canSwitch || busy}
                  onClick={() => onVersion(v)}
                  className={cn(
                    'inline-flex h-7 items-center rounded-md px-3 text-xs disabled:cursor-not-allowed',
                    row.capitalVersion === v
                      ? 'bg-primary-600 font-medium text-white'
                      : 'text-slate-600 hover:bg-slate-100',
                  )}
                >
                  Modal {BD_CAPITAL_VERSION_LABELS[v]}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Modal awal"
              value={rupiah(calc.capital![row.capitalVersion].upfront)}
              hint="Peralatan, setup, peluncuran"
            />
            <Stat
              label="Total modal (normal)"
              value={normal ? rupiah(normal.totalCapital) : '—'}
              hint="Termasuk modal kerja sampai untung"
            />
            <Stat
              label="Mulai untung bulanan"
              value={normal ? monthText(normal.profitableMonth) : '—'}
            />
            <Stat
              label="Balik modal (normal)"
              value={normal ? monthText(normal.paybackMonth) : '—'}
              tone={normal ? (normal.paybackMonth !== null ? 'good' : 'bad') : 'default'}
            />
          </div>
        </div>
      )}
      {conclusion && calc.criteria && <CriteriaList criteria={calc.criteria} />}
    </Card>
  );
}

// ---- Page --------------------------------------------------------------------------------

export function BdManagerDetailPage() {
  const { projectId = '' } = useParams();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.BD_MANAGER_MANAGE);
  const { detail, loadError, actionError, setActionError, busy, act } = useBdMandate(projectId);
  const [searchParams, setSearchParams] = useSearchParams();
  const [open, setOpen] = useState<BdStage | null>(null);

  // Opened from the Inbox (?buka=review): show the stage waiting for review once loaded.
  const [pendingReview, setPendingReview] = useState(() => searchParams.get('buka') === 'review');
  // The Inbox link is used once; drop it so a refresh does not reopen it.
  useEffect(() => {
    if (searchParams.has('buka')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!detail)
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );

  const row = detail.caseDetail;
  const running = detail.project.status === 'running';
  const shown = open ?? (pendingReview && row?.status === 'review' ? row.stage : null);
  const openStage = (stage: BdStage) => {
    setActionError(null);
    setPendingReview(false);
    setOpen(stage);
  };
  const closeStage = () => {
    setPendingReview(false);
    setOpen(null);
  };

  return (
    <>
      <Link
        to="/bd/manager"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <Icon name="chevronLeft" className="size-4" /> BD Manager AIgent
      </Link>

      <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              {detail.project.title}
            </h1>
            <CaseStatusBadge status={row?.status ?? null} />
            {detail.case?.verdict && <VerdictBadge verdict={detail.case.verdict} />}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Business case · mandat masuk {formatDateTime(detail.mandate.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 lg:shrink-0">
          <Link
            to={`/pm-hq/projects/${detail.project.id}`}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50"
          >
            <Icon name="briefcase" className="size-4" /> Buka project
          </Link>
        </div>
      </div>

      {row && (
        <div className="mb-6 max-w-xl">
          <StageStepper status={row.status} stage={row.stage} />
        </div>
      )}

      {actionError && !shown && <Alert className="mb-4">{actionError}</Alert>}

      {!row && (
        <Card className="mb-6 p-5">
          <h2 className="font-semibold text-slate-900">Menunggu untuk mulai</h2>
          <p className="mt-1 text-sm text-slate-600">
            {detail.mandate.instructionStale
              ? 'AI sedang menyesuaikan instruksi mandat dengan perubahan anda.'
              : !running
                ? 'Project tidak sedang berjalan.'
                : 'Business case dimulai otomatis setelah tugas yang menjadi syaratnya selesai.'}
          </p>
          {detail.prerequisites.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {detail.prerequisites.map((task) => (
                <li key={task.ref} className="flex items-center gap-2">
                  <Icon
                    name={task.resolved ? 'check' : 'calendar'}
                    className={cn('size-4', task.resolved ? 'text-emerald-600' : 'text-slate-400')}
                  />
                  <span className="text-slate-700">
                    {task.ref} · {task.title}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {row?.status === 'drafting' && !detail.failure && (
        <Card className="mb-6 flex items-center gap-3 p-4">
          <Spinner className="size-5 text-violet-600" />
          <div>
            <p className="text-sm font-medium text-slate-900">
              {detail.activeJob?.status === 'running'
                ? `AI sedang menyusun ${BD_STAGE_LABELS[row.stage]}`
                : detail.activeJob
                  ? jobText(detail.activeJob)
                  : `Menunggu giliran AI untuk ${BD_STAGE_LABELS[row.stage]}`}
            </p>
            <p className="text-xs text-slate-500">
              Biasanya 2–10 menit (riset harga & patokan). Halaman ini diperbarui otomatis; boleh
              ditinggal.
            </p>
          </div>
        </Card>
      )}

      {detail.failure && (
        <Alert className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Penyusunan {row ? BD_STAGE_LABELS[row.stage] : 'tahap'} gagal:{' '}
              {detail.failure.message}
            </span>
            {canManage && running && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'retry'}
                onClick={() => void act('retry', () => bdService.retryStage(projectId))}
              >
                <Icon name="refresh" className="size-4" /> Coba lagi
              </Button>
            )}
          </div>
        </Alert>
      )}

      {row?.status === 'review' && (
        <Card className="mb-6 flex flex-col gap-3 border-amber-300 bg-amber-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-900">
              {BD_STAGE_LABELS[row.stage]} siap anda review
            </p>
            <p className="text-xs text-slate-600">
              Setujui untuk lanjut ke tahap berikutnya, ubah dulu, atau minta AI merevisi.
            </p>
          </div>
          <Button onClick={() => openStage(row.stage)}>Review sekarang</Button>
        </Card>
      )}

      {row?.conclusionStale && row.status === 'completed' && (
        <Alert variant="info" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Angka sudah berubah sejak kesimpulan ditulis. Perbarui kesimpulan supaya
              rekomendasinya sesuai angka terbaru.
            </span>
            {canManage && running && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'refresh'}
                onClick={() => void act('refresh', () => bdService.refreshConclusion(projectId))}
              >
                <Icon name="sparkles" className="size-4" /> Perbarui kesimpulan
              </Button>
            )}
          </div>
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          {row ? (
            <CaseSummary
              row={row}
              canSwitch={canManage && running && row.status !== 'drafting'}
              busy={busy === 'version'}
              onVersion={(version) =>
                void act('version', () => bdService.setCapitalVersion(projectId, version))
              }
            />
          ) : (
            <EmptyState
              icon="briefcase"
              title="Business case belum dimulai"
              description="Model bisnis, kebutuhan modal, harga, proyeksi, dan kesimpulan muncul di sini tahap demi tahap."
            />
          )}
        </div>

        <aside className="space-y-4">
          {row && (
            <Card className="p-2">
              <h2 className="px-3 pt-3 pb-1 text-xs font-medium tracking-wide text-slate-500 uppercase">
                Tahap business case
              </h2>
              <nav className="flex flex-col">
                {BD_STAGES.map((stage, index) => {
                  const state = stageState(row, stage);
                  const badge = STATE_BADGE[state];
                  return (
                    <button
                      key={stage}
                      type="button"
                      disabled={!hasContent(row, stage) || state === 'drafting'}
                      onClick={() => openStage(stage)}
                      className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 font-medium text-slate-800">
                          {index + 1}. {BD_STAGE_LABELS[stage]}
                          <Badge color={badge.color}>{badge.text}</Badge>
                        </span>
                        <span className="block text-xs text-slate-500">{STAGE_HINTS[stage]}</span>
                      </span>
                      <Icon name="chevronRight" className="size-4 shrink-0 text-slate-400" />
                    </button>
                  );
                })}
              </nav>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="mb-3 font-semibold text-slate-900">Mandat dari HQ</h2>
            <MandateCard mandate={detail.mandate} />
          </Card>

          <Card className="p-5 text-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Kriteria Proyeksi</h2>
              {canManage && (
                <Link to="/bd/settings" className="text-xs text-primary-700 hover:underline">
                  Ubah
                </Link>
              )}
            </div>
            <ul className="space-y-1 text-slate-600">
              <li>Balik modal normal ≤ {detail.settings.paybackNormalMaxMonths} bulan</li>
              <li>Balik modal pesimis ≤ {detail.settings.paybackPessimisticMaxMonths} bulan</li>
              <li>
                Modal maksimal:{' '}
                {detail.settings.maxCapital !== null
                  ? rupiah(detail.settings.maxCapital)
                  : 'tidak dicek'}
              </li>
              <li>
                Target laba bulanan:{' '}
                {detail.settings.targetMonthlyProfit !== null
                  ? rupiah(detail.settings.targetMonthlyProfit)
                  : 'tidak dicek'}
              </li>
            </ul>
          </Card>
        </aside>
      </div>

      <StageModal
        key={shown ?? 'none'}
        detail={detail}
        stage={shown}
        canManage={canManage}
        busy={busy}
        error={shown ? actionError : null}
        onClose={closeStage}
        onApprove={(stage, content) =>
          act('approve', () => bdService.approveStage(projectId, stage, content))
        }
        onRevise={(note) => act('revise', () => bdService.reviseStage(projectId, note))}
        onSave={(stage, content) =>
          act('save', () => bdService.updateStage(projectId, stage, content))
        }
      />
    </>
  );
}
