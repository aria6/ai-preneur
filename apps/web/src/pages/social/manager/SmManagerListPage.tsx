import { type SmMandateItemDto } from '@ai-preneur/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Alert, Badge, EmptyState, PageHeader } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { useDebouncedValue } from '../../../hooks/use-debounced-value';
import { cn } from '../../../lib/cn';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as smService from '../../../services/pm-social.service';
import { CampaignStatusBadge } from './sm-ui';

const POLL_MS = 15_000;

type Tab = 'decision' | 'running' | 'closed';
const TAB_LABELS: Record<Tab, string> = {
  decision: 'Butuh keputusan',
  running: 'Berjalan',
  closed: 'Selesai',
};

const closed = (item: SmMandateItemDto) =>
  item.campaign?.status === 'completed' || item.campaign?.status === 'cancelled';

function inTab(item: SmMandateItemDto, tab: Tab): boolean {
  if (tab === 'decision') return item.openDecisions > 0;
  if (tab === 'running') return !closed(item);
  return closed(item);
}

type Sort = 'newest' | 'next' | 'decision';
const SORT_LABELS: Record<Sort, string> = {
  newest: 'Terbaru',
  next: 'Tayang terdekat',
  decision: 'Butuh keputusan dulu',
};

const nextTime = (item: SmMandateItemDto) =>
  item.campaign?.status === 'running' && item.contentStats?.next
    ? Date.parse(item.contentStats.next.at)
    : Infinity;

function sortItems(items: SmMandateItemDto[], sort: Sort): SmMandateItemDto[] {
  if (sort === 'next') return items.toSorted((a, b) => nextTime(a) - nextTime(b));
  if (sort === 'decision') return items.toSorted((a, b) => b.openDecisions - a.openDecisions);
  return items;
}

type View = 'grid' | 'list';
const VIEW_KEY = 'sm-manager.view';

function useListView(): [View, (next: View) => void] {
  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const update = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Storage unavailable: the choice just isn't remembered.
    }
  };
  return [view, update];
}

// ---- Stages ------------------------------------------------------------------------------

const STEPS = [
  'Strategi & kalender',
  'Menunggu akun',
  'Produksi & tayang',
  'Evaluasi & laporan ke HQ',
] as const;

type Tone = 'drafting' | 'waiting' | 'running' | 'done' | 'cancelled';

const TONE_STYLES: Record<Tone, { text: string; stroke: string; border: string }> = {
  drafting: {
    text: 'text-violet-800',
    stroke: 'stroke-violet-500',
    border: 'border-dashed border-violet-300',
  },
  waiting: { text: 'text-amber-800', stroke: 'stroke-amber-500', border: 'border-slate-200' },
  running: { text: 'text-sky-800', stroke: 'stroke-sky-500', border: 'border-slate-200' },
  done: { text: 'text-emerald-800', stroke: 'stroke-emerald-500', border: 'border-emerald-300' },
  cancelled: { text: 'text-slate-500', stroke: 'stroke-slate-300', border: 'border-slate-200' },
};

/** Current stage (index into STEPS; STEPS.length = completed) and its tone. */
function stageOf(item: SmMandateItemDto): { step: number; tone: Tone } {
  const status = item.campaign?.status ?? null;
  const stats = item.contentStats;
  if (status === 'cancelled') return { step: -1, tone: 'cancelled' };
  if (status === 'completed') return { step: STEPS.length, tone: 'done' };
  if (status === 'running') {
    const allOut = stats !== null && stats.total > 0 && stats.published === stats.total;
    return { step: allOut ? 3 : 2, tone: 'running' };
  }
  if (status === 'waiting_account') return { step: 1, tone: 'waiting' };
  if (status === 'strategy_drafting') return { step: 0, tone: 'drafting' };
  return { step: 0, tone: 'waiting' };
}

function stageCaption(item: SmMandateItemDto): string {
  const { step } = stageOf(item);
  if (step < 0) return 'Campaign dibatalkan';
  if (step >= STEPS.length) return 'Selesai · laporan terkirim ke HQ';
  if (!item.campaign) return `Tahap 1 dari ${STEPS.length} · Belum dimulai`;
  return `Tahap ${step + 1} dari ${STEPS.length} · ${STEPS[step]}`;
}

function cardBorder(item: SmMandateItemDto): string {
  if (item.openDecisions > 0) return 'border-amber-300';
  return TONE_STYLES[stageOf(item).tone].border;
}

// ---- Pieces ------------------------------------------------------------------------------

/** Published / total contents as a ring; the AI drafting the strategy shows a spinner. */
function ProgressRing({ item }: { item: SmMandateItemDto }) {
  const { tone } = stageOf(item);
  if (tone === 'drafting') {
    return (
      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600">
        <Spinner className="size-5" />
      </span>
    );
  }
  const stats = item.contentStats;
  const total = stats?.total ?? 0;
  const published = stats?.published ?? 0;
  const r = 20;
  const circumference = 2 * Math.PI * r;
  const filled = total > 0 ? (published / total) * circumference : 0;
  return (
    <span
      className="relative inline-flex size-12 shrink-0 items-center justify-center"
      aria-label={total > 0 ? `${published} dari ${total} konten tayang` : 'Belum ada kalender'}
    >
      <svg viewBox="0 0 48 48" className="absolute inset-0 size-12 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="5" className="stroke-slate-100" />
        {filled > 0 && (
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${circumference}`}
            className={TONE_STYLES[tone].stroke}
          />
        )}
      </svg>
      <span className="relative text-[11px] font-semibold text-slate-900 tabular-nums">
        {total > 0 ? `${published}/${total}` : '–'}
      </span>
    </span>
  );
}

/** Dots joined by a line + one caption ("Tahap 3 dari 4 · Produksi & tayang"). */
function CampaignStepper({ item }: { item: SmMandateItemDto }) {
  const { step, tone } = stageOf(item);
  const cancelled = step < 0;
  const style = TONE_STYLES[tone];
  return (
    <div aria-label={stageCaption(item)}>
      <ol className="flex items-center">
        {STEPS.map((name, index) => {
          const done = !cancelled && index < step;
          const isCurrent = !cancelled && index === step;
          return (
            <li
              key={name}
              title={name}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn('flex items-center', index > 0 && 'flex-1')}
            >
              {index > 0 && (
                <span
                  className={cn(
                    'h-0.5 flex-1',
                    done || isCurrent ? 'bg-emerald-400' : 'bg-slate-200',
                  )}
                />
              )}
              <span
                className={cn(
                  'shrink-0 rounded-full',
                  done && 'size-2.5 bg-emerald-500',
                  isCurrent && `size-3.5 border-[3px] border-current bg-white ${style.text}`,
                  !done && !isCurrent && 'size-2.5 bg-slate-200',
                )}
              />
              <span className="sr-only">{name}</span>
            </li>
          );
        })}
      </ol>
      <p className={cn('mt-1.5 truncate text-xs font-medium', style.text)}>{stageCaption(item)}</p>
    </div>
  );
}

function ItemBadges({ item }: { item: SmMandateItemDto }) {
  const review = item.contentStats?.review ?? 0;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <CampaignStatusBadge status={item.campaign?.status ?? null} />
      {review > 0 ? (
        <Badge color="amber">{review} konten perlu ditinjau</Badge>
      ) : (
        item.openDecisions > 0 && <Badge color="amber">Butuh keputusan</Badge>
      )}
    </span>
  );
}

const nextFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});

function AccountText({ item }: { item: SmMandateItemDto }) {
  const username = item.campaign?.accountUsername;
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className="shrink-0 font-semibold text-violet-700">IG</span>
      <span className="truncate">{username ? `@${username}` : 'Akun belum dipilih'}</span>
    </span>
  );
}

/** What happens next: the next content going out, the AI at work, or when the mandate came. */
function NextText({ item, stacked = false }: { item: SmMandateItemDto; stacked?: boolean }) {
  const status = item.campaign?.status;
  const next = item.contentStats?.next;
  if (status === 'strategy_drafting') {
    return (
      <span className="inline-flex min-w-0 items-center gap-1 text-violet-700">
        <Spinner className="size-3 shrink-0" />
        <span className="truncate">AI menyusun strategi</span>
      </span>
    );
  }
  if (status === 'running' && next && stacked) {
    return (
      <span className="flex flex-col items-end gap-0.5">
        <span className="inline-flex items-center gap-1 text-slate-400">
          <Icon name="calendar" className="size-3.5 shrink-0" /> Tayang berikutnya
        </span>
        <span className="font-medium whitespace-nowrap text-slate-700">
          {next.ref} · {nextFormatter.format(new Date(next.at))}
        </span>
      </span>
    );
  }
  if (status === 'running' && next) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1">
        <Icon name="calendar" className="size-3.5 shrink-0 text-slate-400" />
        <span className="truncate">
          Tayang berikutnya {next.ref} · {nextFormatter.format(new Date(next.at))}
        </span>
      </span>
    );
  }
  return <span className="truncate">Mandat masuk {formatDateTime(item.mandate.createdAt)}</span>;
}

const CARD_BASE =
  'group rounded-xl border bg-white shadow-xs transition-colors hover:border-primary-300 focus-visible:outline-2 focus-visible:outline-primary-500';

function CampaignCard({ item }: { item: SmMandateItemDto }) {
  return (
    <Link
      to={`/social/manager/${item.project.id}`}
      className={cn(CARD_BASE, 'flex flex-col p-4', cardBorder(item))}
    >
      <div className="flex gap-3">
        <ProgressRing item={item} />
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-primary-700">
            {item.project.title}
          </h2>
          <div className="mt-1.5">
            <ItemBadges item={item} />
          </div>
        </div>
      </div>
      <div className="mt-3">
        <CampaignStepper item={item} />
      </div>
      <div className="flex-1" />
      <div className="mt-3 flex flex-col gap-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <AccountText item={item} />
        <NextText item={item} />
      </div>
    </Link>
  );
}

function CampaignListRow({ item }: { item: SmMandateItemDto }) {
  return (
    <Link
      to={`/social/manager/${item.project.id}`}
      className={cn(CARD_BASE, 'flex items-center gap-4 px-4 py-3', cardBorder(item))}
    >
      <ProgressRing item={item} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate font-semibold text-slate-900 group-hover:text-primary-700">
            {item.project.title}
          </h2>
          <ItemBadges item={item} />
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          <AccountText item={item} />
        </p>
      </div>
      <div className="hidden w-56 shrink-0 sm:block">
        <CampaignStepper item={item} />
      </div>
      <div className="hidden w-52 shrink-0 justify-end text-right text-xs text-slate-500 lg:flex">
        <NextText item={item} stacked />
      </div>
    </Link>
  );
}

// ---- Page --------------------------------------------------------------------------------

/** Social Media Manager AIgent: the mandates PM HQ sent to the social media department. */
export function SmManagerListPage() {
  const [items, setItems] = useState<SmMandateItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const drafting = items?.some((item) => item.campaign?.status === 'strategy_drafting') ?? false;

  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('lihat');
  const tab: Tab = raw === 'decision' || raw === 'closed' ? raw : 'running';
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query);
  const [sort, setSort] = useState<Sort>('newest');
  const [view, setView] = useListView();

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      smService
        .listMandates(controller.signal)
        .then((list) => {
          setItems(list);
          setError(null);
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted) setError(errorMessage(reason));
        });
    void load();
    const timer = drafting ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [drafting]);

  const visible = useMemo(() => {
    if (!items) return null;
    const q = debouncedQuery.trim().toLowerCase();
    const filtered = items.filter(
      (item) =>
        inTab(item, tab) &&
        (!q ||
          item.project.title.toLowerCase().includes(q) ||
          (item.campaign?.accountUsername?.toLowerCase().includes(q) ?? false)),
    );
    return sortItems(filtered, sort);
  }, [items, tab, debouncedQuery, sort]);

  const decisionCount = items?.filter((item) => item.openDecisions > 0).length ?? 0;
  const showTools = items !== null && items.length > 0;
  const Item = view === 'grid' ? CampaignCard : CampaignListRow;

  return (
    <>
      <PageHeader
        title="Social Media Manager AIgent"
        description="Mandat dari Project Manager HQ dijalankan sebagai campaign: anda menyetujui strategi dan kalender konten di awal, lalu konten diproduksi sesuai kalender."
      />

      {showTools && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              aria-label="Cari campaign"
              placeholder="Cari judul atau akun"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
          </div>
          <div className="relative">
            <select
              aria-label="Urutkan"
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
              className="h-9 cursor-pointer appearance-none rounded-lg border border-slate-300 bg-white pr-9 pl-3 text-sm text-slate-700 hover:border-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            >
              {(Object.keys(SORT_LABELS) as Sort[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </select>
            <Icon
              name="chevronDown"
              className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400"
            />
          </div>
          <div
            className="flex rounded-lg border border-slate-300 bg-white p-0.5"
            role="group"
            aria-label="Tampilan"
          >
            {(['grid', 'list'] as View[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                aria-label={key === 'grid' ? 'Tampilan kartu' : 'Tampilan daftar'}
                title={key === 'grid' ? 'Kartu' : 'Daftar'}
                onClick={() => setView(key)}
                className={cn(
                  'inline-flex h-8 w-9 items-center justify-center rounded-md',
                  view === key ? 'bg-primary-600 text-white' : 'text-slate-500 hover:bg-slate-100',
                )}
              >
                <Icon name={key} className="size-4" />
              </button>
            ))}
          </div>
          <div
            className="ml-auto flex w-fit flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
            role="group"
            aria-label="Filter campaign"
          >
            {(Object.keys(TAB_LABELS) as Tab[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() =>
                  setSearchParams(key === 'running' ? {} : { lihat: key }, { replace: true })
                }
                className={cn(
                  'inline-flex h-8 items-center rounded-md px-3 text-sm sm:px-4',
                  tab === key
                    ? 'bg-primary-600 font-medium text-white'
                    : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {TAB_LABELS[key]}
                {key === 'decision' && decisionCount > 0 && (
                  <span
                    className={cn(
                      'ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums',
                      tab === key ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800',
                    )}
                  >
                    {decisionCount}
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
          icon="megaphone"
          title="Belum ada mandat"
          description="Mandat muncul di sini setelah anda menyetujui Rencana Delegasi project PM HQ yang memakai Social Media AIgency."
        />
      )}
      {visible && items && items.length > 0 && visible.length === 0 && (
        <EmptyState
          icon="megaphone"
          title={query.trim() ? 'Tidak ada campaign yang cocok' : 'Tidak ada campaign di sini'}
          description="Coba tab lain atau ubah kata pencarian."
        />
      )}
      {visible && visible.length > 0 && (
        <div className={view === 'grid' ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'space-y-2'}>
          {visible.map((item) => (
            <Item key={item.mandate.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}
