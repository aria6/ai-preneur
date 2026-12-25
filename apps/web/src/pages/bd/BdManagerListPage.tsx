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
import { Alert, Badge, EmptyState, PageHeader } from '../../components/ui/feedback';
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
import { numberText, rupiahShort, VerdictBadge } from './bd-ui';
import { CriteriaChoice, useDefaultCriteria } from './criteria-fields';

const POLL_MS = 10_000;

const TABS = ['review', 'working', 'done'] as const;
type Tab = (typeof TABS)[number];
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

/** What a case without a conclusion is doing now (Diproses tab). */
function progressText(item: BdCaseItemDto): { text: string; failed: boolean } {
  if (item.status === 'failed')
    return {
      text: `Gagal: ${item.errorMessage ?? 'tidak diketahui'} · buka untuk coba lagi`,
      failed: true,
    };
  if (item.status === 'queued') return { text: 'Antre, menunggu giliran AI', failed: false };
  const step =
    item.phase === 'conclusion' ? 'Menulis kesimpulan' : 'Membandingkan cara jalan & harga';
  return {
    text: item.startedAt ? `${step} · mulai ${formatDateTime(item.startedAt)}` : step,
    failed: false,
  };
}

const ROW_GRID =
  'sm:grid sm:grid-cols-[minmax(0,1fr)_8.5rem_7rem_7rem_1rem] sm:items-center sm:gap-4';

function CaseRow({ item }: { item: BdCaseItemDto }) {
  const hasNumbers = item.status === 'review' || item.status === 'completed';
  const progress = hasNumbers ? null : progressText(item);
  const working = item.status === 'queued' || item.status === 'running';
  return (
    <li className="border-t border-slate-100 first:border-t-0">
      <Link
        to={`/bd/manager/${item.id}`}
        className={cn(
          'group block px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500',
          ROW_GRID,
        )}
      >
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900 group-hover:text-primary-700">
            {item.title}
          </p>
          {progress ? (
            <p
              className={cn(
                'mt-0.5 flex items-center gap-1.5 text-xs',
                progress.failed ? 'text-red-600' : 'text-slate-500',
              )}
            >
              {working && <Spinner className="size-3.5 shrink-0" />}
              {progress.failed && <Icon name="alert" className="size-3.5 shrink-0" />}
              <span className="truncate">{progress.text}</span>
            </p>
          ) : (
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {item.source === 'bank_idea' ? 'Bank Idea' : 'Input manual'} ·{' '}
              {formatDateTime(item.updatedAt)}
            </p>
          )}
        </div>
        {hasNumbers ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:contents">
            <span>
              {item.verdict ? (
                <VerdictBadge verdict={item.verdict} />
              ) : item.legacy ? (
                <Badge color="gray">Format lama</Badge>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </span>
            <span className="text-slate-700 tabular-nums sm:text-right">
              <span className="text-slate-500 sm:hidden">Modal </span>
              {item.firstOut !== null ? rupiahShort(item.firstOut) : '—'}
            </span>
            <span
              className={cn(
                'tabular-nums sm:text-right',
                item.breakEvenPct !== null && item.breakEvenPct > 100
                  ? 'text-red-600'
                  : 'text-slate-700',
              )}
            >
              <span className="text-slate-500 sm:hidden">Modal kembali </span>
              {item.breakEvenPct === null
                ? '—'
                : item.breakEvenPct > 100
                  ? 'tidak kembali'
                  : `laku ${numberText(item.breakEvenPct)}%`}
            </span>
          </div>
        ) : (
          <>
            <span className="hidden text-slate-400 sm:block">—</span>
            <span className="hidden text-right text-slate-400 sm:block">—</span>
            <span className="hidden text-right text-slate-400 sm:block">—</span>
          </>
        )}
        <Icon
          name="chevron-right"
          className="hidden size-4 text-slate-400 group-hover:text-primary-600 sm:block"
        />
      </Link>
    </li>
  );
}

/** Manual Cek Proyeksi: the owner describes the idea in their own words. */
function CreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [ownerWay, setOwnerWay] = useState('');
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
        ownerWay,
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
      description="AI membandingkan 2–3 cara menjalankannya, menghitung satu putaran, dan mengecek harga pasar. Anda review sekali di akhir."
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
          hint="Apa yang dijual dan ke siapa."
          rows={5}
          maxLength={BD_DESCRIPTION_MAX}
          value={description}
          error={fieldErrors.description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <TextAreaField
          label="Cara jalan menurut anda (opsional)"
          hint="Tulis langkahnya sesuai bayangan anda. Cara ini selalu ikut dihitung dan dibandingkan dengan cara lain."
          placeholder="Mis. beli kain 1 roll, dijahit konveksi, lalu dijual di marketplace"
          rows={3}
          maxLength={BD_NOTES_MAX}
          value={ownerWay}
          error={fieldErrors.ownerWay}
          onChange={(event) => setOwnerWay(event.target.value)}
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
  const tab: Tab = raw === 'working' || raw === 'done' ? raw : 'review';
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

  const counts = useMemo(
    () =>
      Object.fromEntries(
        TABS.map((key) => [key, items?.filter((item) => inTab(item, key)).length ?? 0]),
      ) as Record<Tab, number>,
    [items],
  );

  return (
    <>
      <PageHeader
        title="BD Manager AIgent"
        description="Cek Proyeksi: apakah bisnis ini layak anda coba, dan lewat cara apa? Dihitung dari satu putaran nyata — mulai dari ide di Bank Idea atau tulis sendiri."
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
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() =>
                  setSearchParams(key === 'review' ? {} : { view: key }, { replace: true })
                }
                className={cn(
                  'inline-flex h-8 items-center rounded-md px-3 text-sm sm:px-4',
                  tab === key
                    ? 'bg-primary-600 font-medium text-white'
                    : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {TAB_LABELS[key]}
                {items && (
                  <span
                    className={cn(
                      'ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums',
                      tab === key
                        ? 'bg-white/25 text-white'
                        : key === 'review' && counts.review > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600',
                    )}
                  >
                    {counts[key]}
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
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div
            className={cn(
              'hidden border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-500',
              ROW_GRID,
            )}
            aria-hidden="true"
          >
            <span>Ide</span>
            <span>Keputusan</span>
            <span className="text-right">Uang keluar</span>
            <span className="text-right">Modal kembali</span>
            <span />
          </div>
          <ul>
            {visible.map((item) => (
              <CaseRow key={item.id} item={item} />
            ))}
          </ul>
        </div>
      )}

      <CreateModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
