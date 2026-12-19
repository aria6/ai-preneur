import {
  ADMIN_TABS,
  PERMISSIONS,
  type AdminAccountDto,
  type AdminItemKind,
  type AdminItemPageDto,
  type AdminTab,
} from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge, Card, EmptyState } from '../../../components/ui/feedback';
import { Toggle } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { cn } from '../../../lib/cn';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as adminService from '../../../services/social-admin.service';
import { useBackOrigin } from '../../../lib/back-origin';
import { AccountDetailHeader } from '../accounts/AccountDetailHeader';
import { Pagination } from '../analysis/Pagination';
import {
  deadlineText,
  KindBadge,
  LabelBadge,
  StatusBadge,
  TAB_LABELS,
  timeOfDay,
} from './admin-ui';
import { ReviewModal } from './ReviewModal';

const ADMIN_LIST = { to: '/social/admin', label: 'Admin Sosmed AIgent' };

type View = AdminTab;
const VIEWS: readonly View[] = ADMIN_TABS;
const REFRESH_MS = 15_000;

function useView(): [View, (view: View) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const view = VIEWS.includes(raw as View) ? (raw as View) : 'review';
  return [
    view,
    (next) =>
      setParams(
        (current) => {
          current.set('tab', next);
          return current;
        },
        { replace: true },
      ),
  ];
}

function BackLink() {
  const { backTo, backLabel } = useBackOrigin(ADMIN_LIST);
  return (
    <Link
      to={backTo}
      className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
    >
      <Icon name="chevronLeft" className="size-4" /> {backLabel}
    </Link>
  );
}

function ControlCard({
  account,
  canManage,
  onChanged,
}: {
  account: AdminAccountDto;
  canManage: boolean;
  onChanged: (account: AdminAccountDto) => void;
}) {
  const { admin } = account;
  const [busy, setBusy] = useState<'toggle' | 'pull' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (name: 'toggle' | 'pull', action: () => Promise<AdminAccountDto>) => {
    setBusy(name);
    setError(null);
    try {
      onChanged(await action());
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <Toggle
          checked={admin.enabled}
          onChange={(enabled) =>
            void act('toggle', () => adminService.setAdminEnabled(account.id, enabled))
          }
          disabled={!canManage || busy !== null}
          label={admin.enabled ? 'Admin Sosmed aktif' : 'Admin Sosmed nonaktif'}
          description={
            admin.enabled
              ? `Komentar dan DM ditarik otomatis sejak ${formatDateTime(admin.enabledAt)}. Tidak ada balasan yang dikirim tanpa persetujuan Anda.`
              : 'Nyalakan untuk menarik komentar dan DM secara otomatis dan menyiapkan draf balasan.'
          }
        />
        {admin.enabled && (
          <div className="flex items-center gap-3">
            <p className="flex items-center gap-2 text-xs text-slate-500">
              {account.pulling && <Spinner className="size-3.5" />}
              {account.pulling
                ? 'Sedang menarik data…'
                : `Terakhir ditarik ${formatDateTime(admin.lastPullAt)}`}
            </p>
            {canManage && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void act('pull', () => adminService.pullAdminNow(account.id))}
                loading={busy === 'pull'}
                disabled={busy !== null || account.pulling}
              >
                <Icon name="refresh" className="size-4" /> Tarik sekarang
              </Button>
            )}
          </div>
        )}
      </div>
      {account.blockedReason && <Alert className="mt-3">{account.blockedReason}</Alert>}
      {admin.enabled && admin.lastPullError && (
        <Alert variant="warning" className="mt-3">
          Tarikan terakhir bermasalah: {admin.lastPullError}
        </Alert>
      )}
      {error && <Alert className="mt-3">{error}</Alert>}
    </Card>
  );
}

const KINDS = [
  ['', 'Semua'],
  ['comment', 'Komentar'],
  ['dm', 'DM'],
] as const;

function KindFilter({
  kind,
  onChange,
}: {
  kind: AdminItemKind | '';
  onChange: (kind: AdminItemKind | '') => void;
}) {
  return (
    <div
      role="group"
      aria-label="Jenis pesan"
      className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5"
    >
      {KINDS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={kind === value}
          onClick={() => onChange(value)}
          className={cn(
            'h-8 rounded-md px-3 text-sm',
            kind === value
              ? 'bg-slate-800 font-medium text-white'
              : 'text-slate-600 hover:bg-slate-100',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function ItemList({
  accountId,
  tab,
  kind,
  version,
  onOpen,
}: {
  accountId: string;
  tab: AdminTab;
  kind: AdminItemKind | '';
  version: number;
  onOpen: (itemId: string) => void;
}) {
  const [paging, setPaging] = useState({ key: `${tab}:${kind}`, page: 1 });
  const page = paging.key === `${tab}:${kind}` ? paging.page : 1;
  const [data, setData] = useState<AdminItemPageDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminService
      .listAdminItems(accountId, {
        tab,
        kind: kind || undefined,
        page,
        signal: controller.signal,
      })
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [accountId, tab, kind, page, version]);

  return (
    <div className="space-y-3">
      {error && <Alert>{error}</Alert>}
      {!data ? (
        <div className="flex justify-center py-12 text-slate-400">
          <Spinner className="size-6" />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          icon="inbox"
          title={tab === 'review' ? 'Kotak masuk kosong' : 'Belum ada'}
          description={
            tab === 'review'
              ? 'Komentar dan DM baru yang perlu dibalas akan muncul di sini.'
              : 'Belum ada pesan di bagian ini.'
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-100">
            {data.items.map((item) => {
              const deadline =
                item.status === 'sent' || item.status === 'expired'
                  ? null
                  : deadlineText(item.replyDeadline);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(item.id)}
                    className="w-full px-4 py-3 text-left hover:bg-slate-50"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">
                        @{item.username ?? 'tidak diketahui'}
                      </span>
                      <KindBadge kind={item.kind} />
                      <LabelBadge label={item.label} />
                      <StatusBadge status={item.status} />
                      {item.autoApproved && <Badge color="green">Otomatis</Badge>}
                      <span className="ml-auto text-[11px] text-slate-500">
                        {formatDateTime(item.incomingAt)}
                      </span>
                    </span>
                    <span className="mt-1 line-clamp-2 block text-sm text-slate-700">
                      {item.text}
                    </span>
                    {(item.finalText ?? item.draft) && (
                      <span className="mt-1 line-clamp-1 block text-xs text-primary-700">
                        ↳ {item.finalText ?? item.draft}
                      </span>
                    )}
                    {item.status === 'needs_owner' && item.aiNote && (
                      <span className="mt-1 line-clamp-1 block text-xs text-amber-700">
                        AI butuh info: {item.aiNote}
                      </span>
                    )}
                    {item.status === 'not_needed' && item.aiNote && (
                      <span className="mt-1 line-clamp-1 block text-xs text-slate-500">
                        {item.aiNote}
                      </span>
                    )}
                    {item.status === 'approved' && (
                      <span className="mt-1 block text-xs text-slate-500">
                        Dikirim sekitar pukul {timeOfDay(item.sendAfter)}
                      </span>
                    )}
                    {item.status === 'failed' && item.errorMessage && (
                      <span className="mt-1 line-clamp-2 block text-xs text-red-600">
                        {item.errorMessage}
                      </span>
                    )}
                    {deadline && (
                      <span className="mt-1 block text-[11px] text-amber-700">{deadline}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onChange={(next) => setPaging({ key: `${tab}:${kind}`, page: next })}
          />
        </Card>
      )}
    </div>
  );
}

/** Admin Sosmed of one account: switch, inbox, scheduled replies and Catatan Akun. */
export function AdminDetailPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.SOCIAL_ADMIN_MANAGE);
  const [view, setView] = useView();
  const origin = useBackOrigin(ADMIN_LIST);
  const [account, setAccount] = useState<AdminAccountDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [kind, setKind] = useState<AdminItemKind | ''>('');

  useEffect(() => {
    const controller = new AbortController();
    adminService
      .getAdminAccount(id, controller.signal)
      .then((result) => {
        setAccount(result);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id, version]);

  // New comments/DMs, AI drafts and sends arrive in the background: refresh regularly.
  useEffect(() => {
    if (openItem) return undefined;
    const timer = setInterval(() => setVersion((value) => value + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, [openItem]);

  if (loadError && !account) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Alert>{loadError}</Alert>
      </div>
    );
  }
  if (!account) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="size-7" />
      </div>
    );
  }

  const { counts } = account;
  const tabCount: Partial<Record<View, number>> = {
    review: counts.review + counts.pending,
    scheduled: counts.scheduled + counts.failed,
  };

  return (
    <>
      <AccountDetailHeader
        backTo={origin.backTo}
        backLabel={origin.backLabel}
        account={account}
        actions={
          <Link
            to={`/social/admin/${account.id}/pengaturan${origin.suffix}`}
            title="Pengaturan Admin Sosmed (Mode Otomatis, Catatan Akun)"
            aria-label="Pengaturan Admin Sosmed"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <Icon name="settings" className="size-5" />
          </Link>
        }
      />
      <div className="space-y-4">
        <ControlCard account={account} canManage={canManage} onChanged={setAccount} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Admin Sosmed"
            className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-white p-0.5"
          >
            {VIEWS.map((candidate) => (
              <button
                key={candidate}
                type="button"
                role="tab"
                aria-selected={view === candidate}
                onClick={() => setView(candidate)}
                className={cn(
                  'h-8 rounded-md px-4 text-sm',
                  view === candidate
                    ? 'bg-primary-600 font-medium text-white'
                    : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {TAB_LABELS[candidate]}
                {tabCount[candidate] ? ` (${tabCount[candidate]})` : ''}
              </button>
            ))}
          </div>
          <KindFilter kind={kind} onChange={setKind} />
        </div>

        <div role="tabpanel">
          <ItemList
            accountId={account.id}
            tab={view}
            kind={kind}
            version={version}
            onOpen={setOpenItem}
          />
        </div>
      </div>

      {openItem && (
        <ReviewModal
          key={openItem}
          itemId={openItem}
          canManage={canManage}
          onClose={() => setOpenItem(null)}
          onChanged={() => setVersion((value) => value + 1)}
        />
      )}
    </>
  );
}
