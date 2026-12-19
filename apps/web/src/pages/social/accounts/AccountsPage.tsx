import { PERMISSIONS, type SocialAccountItemDto } from '@ai-preneur/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';

import { ActionMenu } from '../../../components/ui/ActionMenu';
import { Button } from '../../../components/ui/Button';
import { Alert, Badge, Card, EmptyState, PageHeader } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { withOrigin } from '../../../lib/back-origin';
import { cn } from '../../../lib/cn';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as accountsService from '../../../services/social-accounts.service';
import { InstagramConnectForm } from './InstagramConnectForm';

const DAY_MS = 86_400_000;
const EXPIRY_WARNING_DAYS = 7;

/** A token problem worth a red badge (and "Perbarui token"), or null. */
function tokenProblem(account: SocialAccountItemDto, now: number): string | null {
  if (account.status === 'error') return 'Perlu token baru';
  if (!account.tokenExpiresAt) return null;
  const left = Date.parse(account.tokenExpiresAt) - now;
  if (left <= 0) return 'Token kedaluwarsa';
  if (left <= EXPIRY_WARNING_DAYS * DAY_MS) {
    const days = Math.ceil(left / DAY_MS);
    return days <= 1 ? 'Token habis besok' : `Token habis ${days} hari lagi`;
  }
  return null;
}

type Filter = 'all' | 'used' | 'free' | 'problem';
const FILTER_LABELS: Record<Filter, string> = {
  all: 'Semua',
  used: 'Dipakai',
  free: 'Bebas',
  problem: 'Bermasalah',
};

function inFilter(account: SocialAccountItemDto, filter: Filter, now: number): boolean {
  if (filter === 'used') return account.usage.busyReason !== null;
  if (filter === 'free') return account.usage.busyReason === null;
  if (filter === 'problem') return tokenProblem(account, now) !== null;
  return true;
}

const SHOWN_USES = 3;

/** Campaigns (active first) and Publisher ideas that use the account, as links. */
function UsedBy({ account }: { account: SocialAccountItemDto }) {
  const uses = [
    ...account.campaigns.map((campaign) => ({
      key: `c-${campaign.projectId}`,
      to: `/social/manager/${campaign.projectId}`,
      icon: 'megaphone' as const,
      text: `Campaign: ${campaign.title}`,
      note: campaign.active ? null : 'selesai',
    })),
    ...account.usage.ideas.map((idea) => ({
      key: `i-${idea.id}`,
      to: `/social/publisher/${idea.id}`,
      icon: 'play' as const,
      text: `Publisher: Ide #${idea.ideaNumber} ${idea.title}`,
      note: idea.archived ? 'arsip' : null,
    })),
  ];
  return (
    <div>
      <p className="mb-1 text-xs text-slate-400">Dipakai oleh</p>
      {uses.length === 0 ? (
        <p className="text-sm text-slate-500">Belum dipakai</p>
      ) : (
        <ul className="space-y-1">
          {uses.slice(0, SHOWN_USES).map((use) => (
            <li key={use.key} className="flex min-w-0 items-center gap-1.5 text-sm">
              <Icon name={use.icon} className="size-4 shrink-0 text-slate-400" />
              <Link to={use.to} className="truncate text-primary-700 hover:underline">
                {use.text}
              </Link>
              {use.note && <span className="shrink-0 text-xs text-slate-400">({use.note})</span>}
            </li>
          ))}
          {uses.length > SHOWN_USES && (
            <li className="text-xs text-slate-500">+{uses.length - SHOWN_USES} lainnya</li>
          )}
        </ul>
      )}
    </div>
  );
}

const SHORTCUT =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400';

function AccountCard({
  account,
  now,
  canManage,
  canPerformance,
  canAdmin,
  canCollection,
  onReconnect,
  onRemove,
}: {
  account: SocialAccountItemDto;
  now: number;
  canManage: boolean;
  canPerformance: boolean;
  canAdmin: boolean;
  canCollection: boolean;
  onReconnect: () => void;
  onRemove: () => void;
}) {
  const { usage } = account;
  const problem = tokenProblem(account, now);
  const inUse = usage.ideas.length > 0 || usage.busyReason !== null;
  const activeCampaign = account.campaigns.some((campaign) => campaign.active);
  const here = '/social/accounts';
  return (
    <Card className={cn('flex flex-col gap-3 p-4', problem && 'border-red-300')}>
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-800">
          IG
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900">
            @{account.username ?? account.externalAccountId}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {problem ? (
              <Badge color="red">{problem}</Badge>
            ) : (
              <Badge color="green">Terhubung</Badge>
            )}
            {usage.busyReason ? (
              <Badge color="violet">
                {activeCampaign ? 'Dipakai campaign' : 'Dipakai Publisher'}
              </Badge>
            ) : (
              <Badge color="gray">Bebas</Badge>
            )}
          </div>
        </div>
        {canManage && (
          <ActionMenu
            items={[
              { label: 'Token baru', icon: 'refresh', onSelect: onReconnect },
              {
                label: 'Hapus akun',
                icon: 'trash',
                danger: true,
                onSelect: onRemove,
                disabled: inUse,
                disabledReason: 'Akun yang masih dipakai tidak bisa dihapus',
              },
            ]}
          />
        )}
      </div>

      {account.lastError && <p className="text-xs text-red-600">{account.lastError}</p>}
      <UsedBy account={account} />

      <div className="flex flex-wrap gap-1.5">
        {problem && canManage && (
          <button
            type="button"
            onClick={onReconnect}
            className={cn(SHORTCUT, 'border-red-300 text-red-700 hover:bg-red-50')}
          >
            <Icon name="refresh" className="size-3.5" /> Perbarui token
          </button>
        )}
        {canPerformance && (
          <Link to={withOrigin(`/social/performance/${account.id}`, here)} className={SHORTCUT}>
            <Icon name="chart" className="size-3.5" /> Performance
          </Link>
        )}
        {canAdmin && (
          <Link
            to={withOrigin(`/social/admin/${account.id}`, here)}
            className={SHORTCUT}
            title={account.adminEnabled ? 'Admin Sosmed aktif' : 'Admin Sosmed mati'}
          >
            <Icon name="inbox" className="size-3.5" /> Admin Sosmed
            <span
              aria-hidden="true"
              className={cn(
                'size-2 rounded-full',
                account.adminEnabled ? 'bg-emerald-500' : 'bg-slate-300',
              )}
            />
          </Link>
        )}
        {canCollection && (
          <Link
            to={withOrigin(`/social/analysis/collection/${account.id}`, here)}
            className={SHORTCUT}
          >
            <Icon name="folder" className="size-3.5" /> Data Collection
          </Link>
        )}
      </div>

      <div className="flex-1" />
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span>
          {account.tokenExpiresAt
            ? `Token berlaku s.d. ${formatDateTime(account.tokenExpiresAt)}`
            : 'Token tanpa tanggal kedaluwarsa'}
        </span>
        <span>Ditambahkan {formatDateTime(account.connectedAt)}</span>
      </div>
    </Card>
  );
}

/** Akun Sosial Media: every connected account, where it is used, and its token. */
export function AccountsPage() {
  const { can } = useAuth();
  const canManage =
    can(PERMISSIONS.SOCIAL_PUBLISHER_MANAGE) || can(PERMISSIONS.SOCIAL_MANAGER_MANAGE);
  const [items, setItems] = useState<SocialAccountItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [reconnecting, setReconnecting] = useState<SocialAccountItemDto | null>(null);
  const [removing, setRemoving] = useState<SocialAccountItemDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [now] = useState(() => Date.now());

  const visible = useMemo(() => {
    if (!items) return null;
    const q = query.trim().toLowerCase().replace(/^@/, '');
    return items.filter(
      (account) =>
        inFilter(account, filter, now) &&
        (!q || (account.username ?? account.externalAccountId).toLowerCase().includes(q)),
    );
  }, [items, filter, query, now]);
  const problems = items?.filter((account) => tokenProblem(account, now) !== null).length ?? 0;

  useEffect(() => {
    const controller = new AbortController();
    accountsService
      .listAccounts(controller.signal)
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [version]);

  const saved = (account: SocialAccountItemDto, message: string) => {
    setAdding(false);
    setReconnecting(null);
    setNotice(`${message} @${account.username ?? account.externalAccountId}.`);
    setVersion((v) => v + 1);
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await accountsService.removeAccount(removing.id);
      setNotice('Akun dihapus.');
      setRemoving(null);
      setVersion((v) => v + 1);
    } catch (reason) {
      setError(errorMessage(reason));
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Akun Sosial Media"
        description="Satu tempat untuk semua akun: dipakai Publisher, Performance, Data Collection, dan Social Media Manager. Satu akun hanya bisa dipakai satu jadwal atau campaign aktif."
        actions={
          canManage && (
            <Button onClick={() => setAdding(true)}>
              <Icon name="plus" className="size-4" /> Tambah akun
            </Button>
          )
        }
      />
      {error && <Alert className="mb-4">{error}</Alert>}
      {notice && (
        <Alert variant="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {!items && !error && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="size-7" />
        </div>
      )}
      {items && items.length === 0 && (
        <EmptyState
          icon="users"
          title="Belum ada akun"
          description="Tambahkan akun Instagram dengan access token-nya."
        />
      )}
      {items && items.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              aria-label="Cari akun"
              placeholder="Cari username"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
          </div>
          <div
            className="ml-auto flex w-fit flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
            role="group"
            aria-label="Filter akun"
          >
            {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  'inline-flex h-8 items-center rounded-md px-3 text-sm sm:px-4',
                  filter === key
                    ? 'bg-primary-600 font-medium text-white'
                    : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {FILTER_LABELS[key]}
                {key === 'problem' && problems > 0 && (
                  <span
                    className={cn(
                      'ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums',
                      filter === key ? 'bg-white/25 text-white' : 'bg-red-100 text-red-700',
                    )}
                  >
                    {problems}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
      {visible && items && items.length > 0 && visible.length === 0 && (
        <EmptyState
          icon="users"
          title={query.trim() ? 'Tidak ada akun yang cocok' : 'Tidak ada akun di sini'}
          description="Coba filter lain atau ubah kata pencarian."
        />
      )}
      {visible && visible.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              now={now}
              canManage={canManage}
              canPerformance={can(PERMISSIONS.SOCIAL_PERFORMANCE_VIEW)}
              canAdmin={can(PERMISSIONS.SOCIAL_ADMIN_VIEW)}
              canCollection={can(PERMISSIONS.SOCIAL_ANALYSIS_VIEW)}
              onReconnect={() => setReconnecting(account)}
              onRemove={() => setRemoving(account)}
            />
          ))}
        </div>
      )}

      <Modal
        open={adding || reconnecting !== null}
        onClose={() => {
          setAdding(false);
          setReconnecting(null);
        }}
        title={
          reconnecting
            ? `Token baru untuk @${reconnecting.username ?? reconnecting.externalAccountId}`
            : 'Tambah akun Instagram'
        }
        size="lg"
      >
        <InstagramConnectForm
          onConnected={(account) =>
            saved(account, reconnecting ? 'Token diperbarui untuk' : 'Akun tersimpan:')
          }
          onCancel={() => {
            setAdding(false);
            setReconnecting(null);
          }}
        />
      </Modal>

      <ConfirmDialog
        open={removing !== null}
        title="Hapus akun ini?"
        message="Token dihapus dari sistem, termasuk komentar dan DM yang sudah dikumpulkan dari akun ini. Akun di Instagram tidak terpengaruh."
        confirmLabel="Hapus akun"
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}
