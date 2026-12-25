import {
  BD_EDITABLE_STAGES,
  BD_STAGE_LABELS,
  BD_STAGES,
  PERMISSIONS,
  type BdCriteria,
  type BdCaseDto,
  type BdEditableStage,
  type BdStage,
} from '@ai-preneur/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { ActionMenu } from '../../components/ui/ActionMenu';
import { Button } from '../../components/ui/Button';
import { Alert, Card } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import { useBackOrigin, withOrigin } from '../../lib/back-origin';
import { formatDateTime } from '../../lib/format';
import * as bdService from '../../services/bd.service';
import { ReviseForm } from '../pm-hq/pm-ui';
import {
  CaseStatusBadge,
  numberText,
  pick,
  rupiah,
  Stat,
  VerdictBadge,
  type Picked,
} from './bd-ui';
import { MarketEditor, ModelEditor, PlanEditor } from './stage-editors';
import {
  CheckList,
  ConclusionView,
  MarketView,
  ModelView,
  OutcomeTable,
  PlanView,
} from './stage-views';
import { CriteriaFields } from './criteria-fields';
import { useBdCase } from './use-bd-case';

const isEditable = (stage: BdStage): stage is BdEditableStage =>
  (BD_EDITABLE_STAGES as readonly string[]).includes(stage);

/** The AI is not working on it: the owner may change it. */
const settled = (row: BdCaseDto) => row.status === 'review' || row.status === 'completed';

function SectionBody({
  row,
  stage,
  picked,
  modelActions,
}: {
  row: BdCaseDto;
  stage: BdStage;
  picked: Picked;
  /** Model tab: its Ubah button sits on the Daftar/Canvas row. */
  modelActions?: React.ReactNode;
}) {
  if (stage === 'conclusion' && row.conclusion)
    return <ConclusionView conclusion={row.conclusion} />;
  if (stage === 'plan' && row.plan) return <PlanView plan={row.plan} picked={picked} />;
  if (stage === 'market' && row.plan && row.market && row.calc)
    return <MarketView plan={row.plan} market={row.market} calc={row.calc} picked={picked} />;
  if (stage === 'model' && row.model)
    return <ModelView model={row.model} picked={picked} actions={modelActions} />;
  return <p className="text-sm text-slate-500">Bagian ini belum disusun.</p>;
}

/** Owner's edit of one section, in a modal; saving recomputes every number. */
function EditModal({
  row,
  stage,
  busy,
  error,
  onClose,
  onSave,
}: {
  row: BdCaseDto;
  stage: BdEditableStage;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (content: unknown) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<unknown>(() => structuredClone(row[stage]));
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      busy={busy}
      title={`Ubah ${BD_STAGE_LABELS[stage]}`}
      description="Semua total dihitung ulang setelah disimpan."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button loading={busy} onClick={() => void onSave(draft).then((ok) => ok && onClose())}>
            Simpan & hitung ulang
          </Button>
        </>
      }
    >
      {error && <Alert className="mb-4">{error}</Alert>}
      {row.conclusion && (
        <Alert variant="info" className="mb-4">
          Setelah disimpan, perbarui kesimpulan supaya rekomendasinya ikut angka terbaru.
        </Alert>
      )}
      {stage === 'plan' && <PlanEditor value={draft as never} onChange={setDraft} />}
      {stage === 'market' && <MarketEditor value={draft as never} onChange={setDraft} />}
      {stage === 'model' && <ModelEditor value={draft as never} onChange={setDraft} />}
    </Modal>
  );
}

/** Chooses what the page shows (view only; nothing is saved). */
function OptionSwitch({
  label,
  options,
  value,
  advised,
  onChange,
}: {
  label: string;
  options: readonly { ref: string; name: string }[];
  value: string;
  advised: string;
  onChange: (ref: string) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-slate-500">{label}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
        {options.map((option) => {
          const active = option.ref === value;
          return (
            <button
              key={option.ref}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.ref)}
              className={cn(
                'inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1 text-left text-xs',
                active
                  ? 'border-primary-600 bg-primary-600 font-medium text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50',
              )}
            >
              {option.name}
              {option.ref === advised && (
                <span
                  className={cn(
                    'rounded px-1 text-[10px] font-semibold uppercase',
                    active ? 'bg-white/25' : 'bg-emerald-100 text-emerald-800',
                  )}
                >
                  Disarankan
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function KeyNumbers({ picked }: { picked: Picked }) {
  const { way, wayCalc, sale, option, unit } = picked;
  const comesBack = option.breakEvenPct !== null && option.breakEvenPct <= 100;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        label="Uang keluar putaran pertama"
        value={rupiah(wayCalc.firstOut)}
        hint={
          wayCalc.once > 0
            ? `Rugi maksimal. ${rupiah(wayCalc.cycle)} per putaran + ${rupiah(wayCalc.once)} sekali di awal`
            : 'Rugi maksimal kalau tidak ada yang laku'
        }
      />
      <Stat
        label={`Biaya per ${unit}`}
        value={rupiah(wayCalc.unitCost)}
        hint={`${way.cycleLabel} jadi ${numberText(way.output)} ${unit}`}
      />
      <Stat
        label={`Untung bersih per ${unit}`}
        value={rupiah(option.profitPerUnit)}
        hint={`Dijual ${rupiah(sale.price)}, diterima ${rupiah(option.netPerUnit)}`}
        tone={option.profitPerUnit > 0 ? 'good' : 'bad'}
      />
      <Stat
        label="Modal putaran kembali"
        value={
          comesBack
            ? `Laku ${numberText(option.breakEvenUnits!)} dari ${numberText(way.output)}`
            : 'Tidak kembali'
        }
        hint={
          comesBack && wayCalc.once > 0
            ? `Putaran pertama: ${numberText(option.firstBreakEvenUnits!)} ${unit}, termasuk biaya awal`
            : undefined
        }
        tone={comesBack ? 'default' : 'bad'}
      />
    </div>
  );
}

/** This case's limits (other cases and the defaults are not touched). */
function CriteriaModal({
  initial,
  busy,
  error,
  hasConclusion,
  onClose,
  onSave,
}: {
  initial: BdCriteria;
  busy: boolean;
  error: string | null;
  hasConclusion: boolean;
  onClose: () => void;
  onSave: (criteria: BdCriteria) => Promise<boolean>;
}) {
  const [criteria, setCriteria] = useState<BdCriteria>(initial);
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      busy={busy}
      title="Ubah batas anda"
      description="Hanya untuk Cek Proyeksi ini. Lolos/Tidak lolos langsung dihitung ulang."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button
            loading={busy}
            onClick={() => void onSave(criteria).then((ok) => ok && onClose())}
          >
            Simpan
          </Button>
        </>
      }
    >
      {error && <Alert className="mb-4">{error}</Alert>}
      {hasConclusion && (
        <Alert variant="info" className="mb-2">
          Batas ini menentukan hasilnya, jadi setelah disimpan perbarui kesimpulannya.
        </Alert>
      )}
      <CriteriaFields value={criteria} onChange={setCriteria} />
    </Modal>
  );
}

/** One Cek Proyeksi: what the AI found, one review at the end, numbers editable. */
export function BdManagerDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.BD_MANAGER_MANAGE);
  const { detail, loadError, actionError, setActionError, busy, act } = useBdCase(id);
  // Opened from a Bank Idea idea: "Kembali" returns there.
  const back = useBackOrigin({ to: '/bd/manager', label: 'BD Manager AIgent' });
  const [tab, setTab] = useState<BdStage>('conclusion');
  // Which way to run / sell the page shows (view only); defaults to the advised one.
  const [asked, setAsked] = useState<{ way?: string; sale?: string }>({});
  const [editing, setEditing] = useState<BdEditableStage | null>(null);
  const [revising, setRevising] = useState(false);
  const [editingCriteria, setEditingCriteria] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!detail)
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );

  const row = detail.case;
  const calc = row.calc;
  const picked = row.plan && row.market && calc ? pick(row.plan, row.market, calc, asked) : null;
  const working = row.status === 'queued' || row.status === 'running';
  const ready = settled(row);
  const canAct = canManage && ready;
  const editButton =
    canAct && isEditable(tab) && row[tab] ? (
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          setActionError(null);
          setEditing(tab);
        }}
      >
        <Icon name="edit" className="size-4" /> {tab === 'model' ? 'Ubah' : 'Ubah angka'}
      </Button>
    ) : null;

  const remove = async () => {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await bdService.deleteCase(id);
      void navigate('/bd/manager');
    } catch (error) {
      setDeleteError(errorMessage(error));
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <Link
        to={back.backTo}
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <Icon name="chevronLeft" className="size-4" /> {back.backLabel}
      </Link>

      <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              {row.title}
            </h1>
            <CaseStatusBadge status={row.status} />
            {row.verdict && <VerdictBadge verdict={row.verdict} />}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Cek Proyeksi · {row.source === 'bank_idea' ? 'dari Bank Idea' : 'input manual'} ·{' '}
            {formatDateTime(row.createdAt)}
            {row.approvedAt && ` · disetujui ${formatDateTime(row.approvedAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 lg:shrink-0">
          {canManage && (ready || row.status === 'failed') && (
            <Button variant="secondary" onClick={() => setRevising((open) => !open)}>
              <Icon name="edit" className="size-4" /> Minta revisi
            </Button>
          )}
          {canManage && row.status === 'review' && !row.legacy && (
            <Button
              loading={busy === 'approve'}
              disabled={row.conclusionStale || busy !== null}
              title={row.conclusionStale ? 'Perbarui kesimpulan dulu' : undefined}
              onClick={() => void act('approve', () => bdService.approveCase(id))}
            >
              <Icon name="check" className="size-4" /> Setujui
            </Button>
          )}
          {(row.bankIdeaId || canManage) && (
            <ActionMenu
              items={[
                ...(row.bankIdeaId
                  ? [
                      {
                        label: 'Lihat ide di Bank Idea',
                        icon: 'lightbulb' as const,
                        onSelect: () =>
                          void navigate(
                            withOrigin(`/bank-idea/${row.bankIdeaId}`, `/bd/manager/${id}`),
                          ),
                      },
                    ]
                  : []),
                ...(canManage
                  ? [
                      {
                        label: 'Hapus',
                        icon: 'trash' as const,
                        danger: true,
                        onSelect: () => setDeleting(true),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </div>
      </div>

      {actionError && !editing && !editingCriteria && <Alert className="mb-4">{actionError}</Alert>}

      {revising && (
        <Card className="mb-6 p-4">
          <ReviseForm
            busy={busy === 'revise'}
            hint="AI menyusun ulang semua bagian sesuai catatan anda (riset web lagi)."
            onCancel={() => setRevising(false)}
            onSubmit={(note) =>
              void act('revise', () => bdService.reviseCase(id, note)).then(
                (ok) => ok && setRevising(false),
              )
            }
          />
        </Card>
      )}

      {row.status === 'queued' && detail.settings.paused && (
        <Alert variant="info" className="mb-6">
          AI sedang dinonaktifkan pada{' '}
          <Link to="/bd/settings" className="font-medium underline">
            pengaturan
          </Link>
          . Cek proyeksi ini akan dikerjakan setelah AI diaktifkan kembali.
        </Alert>
      )}

      {working && (
        <Card className="mb-6 flex items-center gap-3 p-4">
          <Spinner className="size-5 text-violet-600" />
          <div>
            <p className="text-sm font-medium text-slate-900">
              {row.status === 'running'
                ? row.phase === 'conclusion'
                  ? 'AI sedang menulis kesimpulan dari angka terbaru'
                  : 'AI sedang membandingkan cara jalan dan mengecek harga pasar'
                : row.queuePosition
                  ? `Menunggu giliran AI · ${row.queuePosition} antrean di depan`
                  : 'Menunggu giliran AI'}
            </p>
            <p className="text-xs text-slate-500">
              {row.phase === 'conclusion'
                ? 'Biasanya kurang dari 1 menit.'
                : 'Biasanya 5–15 menit (riset harga). Halaman ini diperbarui otomatis; boleh ditinggal.'}
            </p>
          </div>
        </Card>
      )}

      {row.status === 'failed' && (
        <Alert className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Gagal: {row.errorMessage ?? 'Proses AI gagal.'}</span>
            {canManage && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'retry'}
                onClick={() => void act('retry', () => bdService.retryCase(id))}
              >
                <Icon name="refresh" className="size-4" /> Coba lagi
              </Button>
            )}
          </div>
        </Alert>
      )}

      {row.conclusionStale && ready && (
        <Alert variant="info" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Angka sudah berubah sejak kesimpulan ditulis. Perbarui kesimpulan supaya
              rekomendasinya sesuai angka terbaru.
            </span>
            {canManage && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'refresh'}
                onClick={() => void act('refresh', () => bdService.refreshConclusion(id))}
              >
                <Icon name="sparkles" className="size-4" /> Perbarui kesimpulan
              </Button>
            )}
          </div>
        </Alert>
      )}

      {row.legacy && ready && (
        <Alert variant="info" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Cek Proyeksi ini memakai format lama (proyeksi 24 bulan). Hitung ulang untuk mendapat
              cara jalan, hitungan satu putaran, dan keputusan format baru.
            </span>
            {canManage && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'recalculate'}
                onClick={() => void act('recalculate', () => bdService.recalculateCase(id))}
              >
                <Icon name="refresh" className="size-4" /> Hitung ulang
              </Button>
            )}
          </div>
        </Alert>
      )}

      {!row.plan || !row.market || !calc || !picked ? (
        <Card className="space-y-4 p-5 text-sm text-slate-600">
          <div>
            <p className="font-medium text-slate-900">Yang dicek</p>
            <p className="mt-1 whitespace-pre-line">{row.description}</p>
            {row.ownerWay && (
              <p className="mt-2 whitespace-pre-line text-slate-500">
                Cara jalan menurut anda: {row.ownerWay}
              </p>
            )}
            {row.notes && <p className="mt-2 text-slate-500">Catatan: {row.notes}</p>}
          </div>
          {row.legacySummary && (
            <div>
              <p className="font-medium text-slate-900">Kesimpulan lama</p>
              <p className="mt-1 whitespace-pre-line">{row.legacySummary}</p>
            </div>
          )}
        </Card>
      ) : (
        <div className="space-y-5">
          <Card className="space-y-5 p-5">
            {row.conclusion && (
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="font-semibold text-slate-900">Keputusan</h2>
                  <VerdictBadge verdict={calc.recommended.verdict} />
                </div>
                {row.conclusion.blocker && (
                  <p className="mb-2 text-sm font-medium text-red-700">
                    Penghalang: {row.conclusion.blocker}
                  </p>
                )}
                <p className="text-sm whitespace-pre-line text-slate-700">
                  {row.conclusion.summary}
                </p>
              </div>
            )}
            <div className="space-y-3">
              <h2 className="font-semibold text-slate-900">Hitungan satu putaran</h2>
              <div className="grid gap-3 lg:grid-cols-2">
                <OptionSwitch
                  label="Cara jalan"
                  options={row.plan.ways.map((w) => ({
                    ref: w.ref,
                    name: w.fromOwner ? `${w.name} (cara anda)` : w.name,
                  }))}
                  value={picked.way.ref}
                  advised={calc.recommended.way}
                  onChange={(way) => setAsked((current) => ({ ...current, way }))}
                />
                <OptionSwitch
                  label="Cara jual"
                  options={row.market.sales.map((s) => ({
                    ref: s.ref,
                    name: `${s.name} · ${rupiah(s.price)}`,
                  }))}
                  value={picked.sale.ref}
                  advised={calc.recommended.sale}
                  onChange={(sale) => setAsked((current) => ({ ...current, sale }))}
                />
              </div>
              <KeyNumbers picked={picked} />
              <OutcomeTable picked={picked} />
              {picked.option.target && row.criteria.targetMonthlyProfit !== null && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  Untuk untung {rupiah(row.criteria.targetMonthlyProfit)} per bulan, anda perlu
                  menjual{' '}
                  <span className="font-semibold">
                    {numberText(picked.option.target.units)} {picked.unit} per bulan
                  </span>{' '}
                  ({numberText(picked.option.target.rounds)} putaran).
                </p>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  Dibanding batas anda <VerdictBadge verdict={picked.option.verdict} />
                </h3>
                {canManage && (ready || row.status === 'failed') && (
                  <Button size="sm" variant="secondary" onClick={() => setEditingCriteria(true)}>
                    <Icon name="edit" className="size-4" /> Ubah batas
                  </Button>
                )}
              </div>
              <CheckList checks={picked.option.checks} />
            </div>
          </Card>

          <Card className="p-0">
            <div
              className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3 pt-3"
              role="tablist"
              aria-label="Bagian Cek Proyeksi"
            >
              {BD_STAGES.map((stage) => (
                <button
                  key={stage}
                  type="button"
                  role="tab"
                  aria-selected={tab === stage}
                  onClick={() => setTab(stage)}
                  className={cn(
                    '-mb-px shrink-0 border-b-2 px-3 pb-2.5 text-sm whitespace-nowrap',
                    tab === stage
                      ? 'border-primary-600 font-medium text-primary-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800',
                  )}
                >
                  {BD_STAGE_LABELS[stage]}
                </button>
              ))}
            </div>
            <div className="p-5">
              {editButton && tab !== 'model' && (
                <div className="mb-4 flex justify-end">{editButton}</div>
              )}
              <SectionBody
                row={row}
                stage={tab}
                picked={picked}
                modelActions={tab === 'model' ? editButton : null}
              />
            </div>
          </Card>
        </div>
      )}

      {editing && (
        <EditModal
          row={row}
          stage={editing}
          busy={busy === 'save'}
          error={actionError}
          onClose={() => setEditing(null)}
          onSave={(content) => act('save', () => bdService.updateSection(id, editing, content))}
        />
      )}

      {editingCriteria && (
        <CriteriaModal
          initial={row.criteria}
          busy={busy === 'criteria'}
          error={actionError}
          hasConclusion={row.conclusion !== null}
          onClose={() => setEditingCriteria(false)}
          onSave={(criteria) => act('criteria', () => bdService.updateCriteria(id, criteria))}
        />
      )}

      <ConfirmDialog
        open={deleting}
        title="Hapus Cek Proyeksi?"
        message={`"${row.title}" dan semua angkanya dihapus permanen.`}
        loading={deleteBusy}
        error={deleteError}
        onConfirm={() => void remove()}
        onClose={() => {
          setDeleting(false);
          setDeleteError(null);
        }}
      />
    </>
  );
}
