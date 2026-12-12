import {
  BANK_IDEA_LABEL_TEXT,
  BANK_IDEA_LABELS,
  BANK_IDEA_MARKET_SCOPE_LABELS,
  PERMISSIONS,
  type BankIdeaLabel,
  type BankIdeaListFilter,
  type BankIdeaSummaryDto,
} from '@ai-preneur/shared';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, EmptyState, PageHeader } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { useAuth } from '../../hooks/use-auth';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { cn } from '../../lib/cn';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import * as bankIdeaService from '../../services/bank-idea.service';
import * as pmService from '../../services/pm-hq.service';
import { IdeaFilterTabs, useIdeaListFilter } from '../social/components/IdeaFilterTabs';
import { ActiveRunBadge, LabelBadge, ScoreRing } from './bank-idea-ui';

const POLL_MS = 10_000;

type Sort = 'newest' | 'score_desc' | 'score_asc';
const SORT_LABELS: Record<Sort, string> = {
  newest: 'Terbaru',
  score_desc: 'Skor tertinggi',
  score_asc: 'Skor terendah',
};

/** Quick filter chips: a score label, not researched yet, or already followed up. */
type Chip = 'all' | BankIdeaLabel | 'none' | 'executed';
const CHIP_TEXT: Record<Chip, string> = {
  all: 'Semua',
  ...BANK_IDEA_LABEL_TEXT,
  none: 'Belum diriset',
  executed: 'Dieksekusi',
};
const CHIPS: Chip[] = ['all', ...BANK_IDEA_LABELS, 'none', 'executed'];
const CHIP_IDLE: Record<Chip, string> = {
  all: 'border-slate-300 text-slate-700',
  execute: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  validate: 'border-amber-200 bg-amber-50 text-amber-800',
  park: 'border-slate-200 bg-slate-50 text-slate-700',
  none: 'border-slate-200 bg-slate-50 text-slate-700',
  executed: 'border-violet-200 bg-violet-50 text-violet-800',
};

function matchesChip(idea: BankIdeaSummaryDto, chip: Chip): boolean {
  if (chip === 'all') return true;
  if (chip === 'none') return idea.latestLabel === null;
  if (chip === 'executed') return idea.stage === 'executed';
  return idea.latestLabel === chip;
}

type View = 'grid' | 'list';
const VIEW_KEY = 'bank-idea.view';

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

function sortIdeas(items: BankIdeaSummaryDto[], sort: Sort): BankIdeaSummaryDto[] {
  if (sort === 'newest') return items;
  // Ideas without a score always go last.
  return items.toSorted((a, b) => {
    if (a.latestScore === null) return b.latestScore === null ? 0 : 1;
    if (b.latestScore === null) return -1;
    return sort === 'score_desc' ? b.latestScore - a.latestScore : a.latestScore - b.latestScore;
  });
}

function minutesSince(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60_000)) : null;
}

function cardBorder(idea: BankIdeaSummaryDto): string {
  if (idea.activeRun) return 'border-dashed border-sky-300';
  if (idea.latestLabel === 'execute') return 'border-emerald-300';
  if (idea.latestLabel === 'validate') return 'border-amber-300';
  return 'border-slate-200';
}

// ---- Pieces ------------------------------------------------------------------------------

function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn('mt-0.5 text-2xl font-semibold tabular-nums', tone ?? 'text-slate-900')}>
        {value}
      </p>
    </div>
  );
}

function IdeaAvatar({ idea }: { idea: BankIdeaSummaryDto }) {
  if (idea.activeRun?.status === 'running') {
    return (
      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600">
        <Spinner className="size-5" />
      </span>
    );
  }
  return <ScoreRing score={idea.latestScore} label={idea.latestLabel} />;
}

function IdeaBadges({ idea, followUps }: { idea: BankIdeaSummaryDto; followUps: number }) {
  const badges = [
    idea.latestLabel && <LabelBadge key="label" label={idea.latestLabel} />,
    idea.activeRun && <ActiveRunBadge key="run" run={idea.activeRun} />,
    idea.changedSinceResearch && (
      <Badge key="changed" color="amber">
        Berubah sejak riset
      </Badge>
    ),
    followUps > 0 && (
      <Badge key="pm" color="violet">
        {followUps} project
      </Badge>
    ),
    idea.archivedAt !== null && (
      <Badge key="archived" color="gray">
        Arsip
      </Badge>
    ),
  ].filter(Boolean);
  if (badges.length === 0) return null;
  return <div className="flex flex-wrap items-center gap-1.5">{badges}</div>;
}

function MarketText({ idea }: { idea: BankIdeaSummaryDto }) {
  return (
    <span className="inline-flex items-center gap-1" title="Cakupan pasar yang dipakai saat riset">
      <Icon name={idea.marketScope === 'global' ? 'globe' : 'mapPin'} className="size-3.5" />
      Pasar {BANK_IDEA_MARKET_SCOPE_LABELS[idea.marketScope]}
    </span>
  );
}

function ResearchMeta({ idea }: { idea: BankIdeaSummaryDto }) {
  if (idea.activeRun?.status === 'running') {
    const minutes = minutesSince(idea.activeRun.startedAt);
    return (
      <span className="text-sky-700">
        Sedang diriset{minutes !== null ? ` · ${minutes < 1 ? '<1' : minutes} mnt` : ''}
      </span>
    );
  }
  if (idea.lastResearchedAt) return <span>Riset {formatDateTime(idea.lastResearchedAt)}</span>;
  return <span>Dibuat {formatDateTime(idea.createdAt)}</span>;
}

interface ItemProps {
  idea: BankIdeaSummaryDto;
  followUps: number;
  /** Set when the user may start a research from the list (idea not researched yet). */
  onResearch?: () => void;
  researchBusy: boolean;
}

function ResearchButton({ onResearch, busy }: { onResearch: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      onClick={onResearch}
      disabled={busy}
      className="relative z-10 inline-flex h-7 items-center gap-1.5 rounded-md border border-primary-200 bg-primary-50 px-2.5 text-xs font-medium text-primary-700 hover:bg-primary-100 disabled:opacity-60"
    >
      {busy ? <Spinner className="size-3" /> : <Icon name="sparkles" className="size-3.5" />}
      Riset sekarang
    </button>
  );
}

/** The whole card is clickable via the title link's overlay; buttons sit above it. */
const STRETCHED_LINK =
  'after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none group-focus-within:text-primary-700';

function IdeaCard({ idea, followUps, onResearch, researchBusy }: ItemProps) {
  return (
    <div
      className={cn(
        'group relative flex flex-col rounded-xl border bg-white p-4 shadow-xs transition-colors hover:border-primary-300 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-primary-500',
        cardBorder(idea),
      )}
    >
      <div className="flex gap-3">
        <IdeaAvatar idea={idea} />
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-primary-700">
            <Link to={`/bank-idea/${idea.id}`} className={STRETCHED_LINK}>
              {idea.title}
            </Link>
          </h2>
          <p className="mt-1 line-clamp-2 text-sm text-slate-500">{idea.summary}</p>
        </div>
      </div>
      <div className="mt-3">
        <IdeaBadges idea={idea} followUps={followUps} />
      </div>
      <div className="flex-1" />
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <MarketText idea={idea} />
        {onResearch ? (
          <ResearchButton onResearch={onResearch} busy={researchBusy} />
        ) : (
          <ResearchMeta idea={idea} />
        )}
      </div>
    </div>
  );
}

function IdeaListRow({ idea, followUps, onResearch, researchBusy }: ItemProps) {
  return (
    <div className="group relative flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs transition-colors hover:border-primary-300 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-primary-500">
      <IdeaAvatar idea={idea} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate font-semibold text-slate-900 group-hover:text-primary-700">
            <Link to={`/bank-idea/${idea.id}`} className={STRETCHED_LINK}>
              {idea.title}
            </Link>
          </h2>
          <IdeaBadges idea={idea} followUps={followUps} />
        </div>
        <p className="mt-0.5 truncate text-sm text-slate-500">{idea.summary}</p>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1 text-xs text-slate-500 sm:flex">
        <MarketText idea={idea} />
        {onResearch ? (
          <ResearchButton onResearch={onResearch} busy={researchBusy} />
        ) : (
          <ResearchMeta idea={idea} />
        )}
      </div>
    </div>
  );
}

// ---- Page --------------------------------------------------------------------------------

export function BankIdeaListPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.BANK_IDEA_MANAGE);
  const [filter, setFilter] = useIdeaListFilter();
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<{
    filter: BankIdeaListFilter;
    items: BankIdeaSummaryDto[] | null;
    error: string | null;
  } | null>(null);
  const current = loaded?.filter === filter ? loaded : null;
  const items = current?.items ?? null;
  const loadError = current?.error ?? null;

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query);
  const [chip, setChip] = useState<Chip>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [view, setView] = useListView();
  const [researchingId, setResearchingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const hasActive = items?.some((idea) => idea.activeRun !== null) ?? false;
  const canViewPm = can(PERMISSIONS.PM_HQ_VIEW);
  const [followUps, setFollowUps] = useState<Map<string, number>>(() => new Map());

  useEffect(() => {
    if (!canViewPm) return;
    const controller = new AbortController();
    pmService
      .getIdeaLinks(controller.signal)
      .then(setFollowUps)
      .catch(() => undefined);
    return () => controller.abort();
  }, [canViewPm]);

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      bankIdeaService
        .listIdeas(filter, controller.signal)
        .then((list) => setLoaded({ filter, items: list, error: null }))
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setLoaded({ filter, items: null, error: errorMessage(error) });
        });
    void load();
    // Refresh while a research is queued or running, so scores appear by themselves.
    const timer = hasActive ? setInterval(() => void load(), POLL_MS) : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [filter, hasActive, reloadKey]);

  const stats = useMemo(() => {
    const list = items ?? [];
    return {
      total: list.length,
      execute: list.filter((idea) => idea.latestLabel === 'execute').length,
      validate: list.filter((idea) => idea.latestLabel === 'validate').length,
      running: list.filter((idea) => idea.activeRun?.status === 'running').length,
      queued: list.filter((idea) => idea.activeRun?.status === 'queued').length,
    };
  }, [items]);

  const chipCounts = useMemo(() => {
    const counts = new Map<Chip, number>();
    for (const key of CHIPS)
      counts.set(key, (items ?? []).filter((idea) => matchesChip(idea, key)).length);
    return counts;
  }, [items]);

  const visible = useMemo(() => {
    if (!items) return null;
    const q = debouncedQuery.trim().toLowerCase();
    const filtered = items.filter(
      (idea) =>
        (!q || idea.title.toLowerCase().includes(q) || idea.summary.toLowerCase().includes(q)) &&
        matchesChip(idea, chip),
    );
    return sortIdeas(filtered, sort);
  }, [items, debouncedQuery, chip, sort]);

  const research = (id: string) => {
    setActionError(null);
    setResearchingId(id);
    bankIdeaService
      .startResearch(id)
      .then(() => setReloadKey((key) => key + 1))
      .catch((error: unknown) => setActionError(errorMessage(error)))
      .finally(() => setResearchingId(null));
  };

  const addButton = canManage && (
    <Button onClick={() => navigate('/bank-idea/baru')}>
      <Icon name="plus" className="size-4" /> Tambah ide
    </Button>
  );

  const showTools = items !== null && items.length > 0;
  const Item = view === 'grid' ? IdeaCard : IdeaListRow;

  return (
    <>
      <PageHeader
        title="Bank Idea"
        description="Kumpulkan semua ide, riset dengan AI (tren, pasar, kompetitor, monetisasi), lalu bandingkan skornya."
        actions={addButton}
      />

      {showTools && filter === 'active' && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total ide" value={stats.total} />
          <Stat label="Layak dieksekusi" value={stats.execute} tone="text-emerald-700" />
          <Stat label="Perlu validasi" value={stats.validate} tone="text-amber-700" />
          <Stat
            label="Sedang diriset"
            value={
              <>
                {stats.running}
                {stats.queued > 0 && (
                  <span className="ml-1.5 text-sm font-normal text-slate-500">
                    · {stats.queued} antre
                  </span>
                )}
              </>
            }
            tone="text-sky-700"
          />
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {showTools && (
          <>
            <div className="relative min-w-48 flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                aria-label="Cari ide"
                placeholder="Cari judul atau ringkasan"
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
                    view === key
                      ? 'bg-primary-600 text-white'
                      : 'text-slate-500 hover:bg-slate-100',
                  )}
                >
                  <Icon name={key} className="size-4" />
                </button>
              ))}
            </div>
          </>
        )}
        <IdeaFilterTabs value={filter} onChange={setFilter} className="ml-auto" />
      </div>

      {showTools && (
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter label">
          {CHIPS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={chip === key}
              onClick={() => setChip(key)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                chip === key
                  ? 'border-primary-600 bg-primary-600 text-white'
                  : `${CHIP_IDLE[key]} hover:border-primary-300`,
              )}
            >
              {CHIP_TEXT[key]}
              <span className={cn('tabular-nums', chip === key ? 'text-white/80' : 'opacity-70')}>
                {chipCounts.get(key) ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}

      {actionError && <Alert className="mb-4">{actionError}</Alert>}

      {loadError ? (
        <Alert>{loadError}</Alert>
      ) : visible === null ? (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      ) : items?.length === 0 && filter === 'archived' ? (
        <EmptyState
          icon="lightbulb"
          title="Belum ada ide yang diarsip"
          description="Ide bisa diarsip dari halaman detailnya."
        />
      ) : items?.length === 0 ? (
        <EmptyState
          icon="lightbulb"
          title="Bank Idea masih kosong"
          description="Tambahkan ide pertama: tempel ide mentah, rapikan dengan AI, lalu riset untuk mendapatkan skornya."
          action={addButton}
        />
      ) : visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">
          Tidak ada ide yang cocok dengan filter.
        </p>
      ) : (
        <div className={view === 'grid' ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'space-y-2'}>
          {visible.map((idea) => (
            <Item
              key={idea.id}
              idea={idea}
              followUps={followUps.get(idea.id) ?? 0}
              onResearch={
                canManage &&
                idea.latestScore === null &&
                idea.activeRun === null &&
                idea.archivedAt === null
                  ? () => research(idea.id)
                  : undefined
              }
              researchBusy={researchingId === idea.id}
            />
          ))}
        </div>
      )}
    </>
  );
}
