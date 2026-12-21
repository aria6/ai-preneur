import {
  BD_DESCRIPTION_MAX,
  BD_NOTES_MAX,
  PERMISSIONS,
  type BdCaseItemDto,
  type BdCriteria,
} from '@ai-preneur/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, EmptyState, PageHeader } from '../../components/ui/feedback';
import { TextAreaField, TextField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { cn } from '../../lib/cn';
import { apiFieldErrors, errorMessage, type FieldErrors } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import * as bdService from '../../services/bd.service';
import { CaseStatusBadge, monthText, rupiah, VerdictBadge } from './bd-ui';
import { CriteriaChoice, useDefaultCriteria } from './criteria-fields';

const POLL_MS = 10_000;

type Tab = 'review' | 'working' | 'done';
const TAB_LABELS: Record<Tab, string> = {
  review: 'Perlu review',
  working: 'Diproses',
  done: 'Disetujui',
};

function inTab(item: BdCaseItemDto, tab: Tab): boolean {
  if (tab === 'review') return item.status === 'review';
  if (tab === 'done') return item.status === 'completed';
  return item.status === 'queued' || item.status === 'running' || item.status === 'failed';
}

function CaseCard({ item }: { item: BdCaseItemDto }) {
  const working = item.status === 'queued' || item.status === 'running';
  return (
    <Link
      to={`/bd/manager/${item.id}`}
      className={cn(
        'group flex flex-col rounded-xl border bg-white p-4 shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500',
        item.status === 'review'
          ? 'border-amber-300'
          : item.status === 'completed'
            ? 'border-emerald-300'
            : working
              ? 'border-dashed border-violet-300'
              : item.status === 'failed'
                ? 'border-red-300'
                : 'border-slate-200',
      )}
    >
      <div className="flex gap-3">
        <span
          className={cn(
            'inline-flex size-12 shrink-0 items-center justify-center rounded-full',
            working ? 'bg-violet-50 text-violet-600' : 'bg-slate-50 text-slate-500',
          )}
        >
          {working ? <Spinner className="size-5" /> : <Icon name="chart" className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-primary-700">
            {item.title}
          </h2>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <CaseStatusBadge status={item.status} />
            {item.verdict && <VerdictBadge verdict={item.verdict} />}
          </span>
        </div>
      </div>
      <div className="flex-1" />
      <div className="mt-3 flex flex-col gap-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
        {item.totalCapital !== null ? (
          <span>
            Total modal {rupiah(item.totalCapital)} · balik modal{' '}
            {monthText(item.paybackMonth).toLowerCase()}
          </span>
        ) : (
          <span>Angka proyeksi belum ada</span>
        )}
        <span>
          {item.source === 'bank_idea' ? 'Dari Bank Idea' : 'Input manual'} ·{' '}
          {formatDateTime(item.createdAt)}
        </span>
      </div>
    </Link>
  );
}

/** Manual Cek Proyeksi: the owner describes the idea in their own words. */
function CreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [criteria, setCriteria] = useState<BdCriteria | null>(null);
  const defaults = useDefaultCriteria(open);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const submit = async () => {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const created = await bdService.createCase({
        title,
        description,
        notes,
        ...(criteria ? { criteria } : {}),
      });
      void navigate(`/bd/manager/${created.case.id}`);
    } catch (reason) {
      setFieldErrors(apiFieldErrors(reason));
      setError(errorMessage(reason));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      busy={busy}
      title="Cek Proyeksi baru"
      description="AI menyusun model bisnis, kebutuhan modal, harga, proyeksi 24 bulan, dan kesimpulan sekaligus. Anda review sekali di akhir."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            <Icon name="sparkles" className="size-4" /> Mulai cek
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <TextField
          label="Judul"
          placeholder="Mis. Jasa print 3D custom"
          value={title}
          error={fieldErrors.title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <TextAreaField
          label="Ceritakan idenya"
          hint="Apa yang dijual, ke siapa, dan bagaimana kira-kira jalannya."
          rows={5}
          maxLength={BD_DESCRIPTION_MAX}
          value={description}
          error={fieldErrors.description}
          onChange={(event) => setDescription(event.target.value)}
        />

        {defaults && (
          <CriteriaChoice
            defaults={defaults}
            value={criteria}
            onChange={setCriteria}
            errors={fieldErrors}
          />
        )}
        <TextAreaField
          label="Catatan (opsional)"
          hint="Mis. aset yang sudah anda punya, modal yang siap, batasan waktu."
          rows={3}
          maxLength={BD_NOTES_MAX}
          value={notes}
          error={fieldErrors.notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
    </Modal>
  );
}

/** BD Manager AIgent: Cek Proyeksi list (from Bank Idea or manual). */
export function BdManagerListPage() {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.BD_MANAGER_MANAGE);
  const [items, setItems] = useState<BdCaseItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const working = items?.some((i) => i.status === 'queued' || i.status === 'running') ?? false;

  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('view');
  const tab: Tab = raw === 'review' || raw === 'done' ? raw : 'working';
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query);

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      bdService
        .listCases({}, controller.signal)
        .then((list) => {
          setItems(list);
          setError(null);
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted) setError(errorMessage(reason));
        });
    void load();
    const timer = working ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [working]);

  const visible = useMemo(() => {
    if (!items) return null;
    const q = debouncedQuery.trim().toLowerCase();
    return items.filter((item) => inTab(item, tab) && (!q || item.title.toLowerCase().includes(q)));
  }, [items, tab, debouncedQuery]);

  const reviewCount = items?.filter((item) => item.status === 'review').length ?? 0;

  return (
    <>
      <PageHeader
        title="BD Manager AIgent"
        description="Cek Proyeksi: apakah bisnis ini layak anda jalankan? Model bisnis, kebutuhan modal, harga, proyeksi 24 bulan, dan kesimpulan — mulai dari ide di Bank Idea atau tulis sendiri."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Icon name="plus" className="size-4" /> Cek Proyeksi baru
            </Button>
          )
        }
      />

      {items && items.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              aria-label="Cari Cek Proyeksi"
              placeholder="Cari judul"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
          </div>
          <div
            className="ml-auto flex w-fit flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
            role="group"
            aria-label="Filter Cek Proyeksi"
          >
            {(['review', 'working', 'done'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() =>
                  setSearchParams(key === 'working' ? {} : { view: key }, { replace: true })
                }
                className={cn(
                  'inline-flex h-8 items-center rounded-md px-3 text-sm sm:px-4',
                  tab === key
                    ? 'bg-primary-600 font-medium text-white'
                    : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {TAB_LABELS[key]}
                {key === 'review' && reviewCount > 0 && (
                  <span
                    className={cn(
                      'ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums',
                      tab === key ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800',
                    )}
                  >
                    {reviewCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <Alert className="mb-4">{error}</Alert>}
      {!items && !error && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      )}
      {items && items.length === 0 && (
        <EmptyState
          icon="chart"
          title="Belum ada Cek Proyeksi"
          description="Buka ide di Bank Idea lalu tekan “Cek Proyeksi”, atau mulai dari sini dengan menulis idenya sendiri."
        />
      )}
      {visible && items && items.length > 0 && visible.length === 0 && (
        <EmptyState
          icon="chart"
          title={query.trim() ? 'Tidak ada yang cocok' : 'Tidak ada Cek Proyeksi di sini'}
          description="Coba tab lain atau ubah kata pencarian."
        />
      )}
      {visible && visible.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => (
            <CaseCard key={item.id} item={item} />
          ))}
        </div>
      )}

      <CreateModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
