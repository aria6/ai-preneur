import type { SmAdminStatusDto } from '@ai-preneur/shared';
import { Link } from 'react-router';

import { Alert, Badge, Card } from '../../../components/ui/feedback';
import { Icon, type IconName } from '../../../components/ui/Icon';
import { withOrigin } from '../../../lib/back-origin';

const LINK =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400';

function PageLink({ to, icon, children }: { to: string; icon: IconName; children: string }) {
  return (
    <Link to={to} className={LINK}>
      <Icon name={icon} className="size-4" /> {children}
    </Link>
  );
}

/**
 * The campaign's Instagram account in one card: change it, open its Performance and Admin
 * Sosmed pages (their "Kembali" returns here), and Admin Sosmed's state.
 */
export function CampaignAccountCard({
  projectId,
  accountId,
  username,
  admin,
  onChange,
  canPerformance,
  canAdmin,
}: {
  projectId: string;
  accountId: string;
  username: string | null;
  admin: SmAdminStatusDto | null;
  /** Shown as "Ganti" when the account may be changed now. */
  onChange: (() => void) | null;
  canPerformance: boolean;
  canAdmin: boolean;
}) {
  const here = `/social/manager/${projectId}`;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-800">
            IG
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900">
              {username ? `@${username}` : 'Akun Instagram'}
            </p>
            <p className="text-xs text-slate-500">
              Akun campaign
              {onChange && (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="font-medium text-primary-700 hover:underline"
                    onClick={onChange}
                  >
                    Ganti
                  </button>
                </>
              )}
            </p>
          </div>
        </div>
        {(canPerformance || canAdmin) && (
          <div className="flex flex-wrap gap-2">
            {canPerformance && (
              <PageLink to={withOrigin(`/social/performance/${accountId}`, here)} icon="chart">
                Performance
              </PageLink>
            )}
            {canAdmin && (
              <PageLink to={withOrigin(`/social/admin/${accountId}`, here)} icon="inbox">
                Admin Sosmed
              </PageLink>
            )}
          </div>
        )}
      </div>
      {admin && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-sm">
          <span className="font-medium text-slate-800">Admin Sosmed</span>
          <Badge color={admin.enabled ? 'green' : 'gray'}>{admin.enabled ? 'Aktif' : 'Mati'}</Badge>
          {admin.enabled && (
            <Badge color={admin.autoEnabled ? 'violet' : 'gray'}>
              Mode Otomatis {admin.autoEnabled ? 'menyala' : 'mati'}
            </Badge>
          )}
          <span className="text-slate-500">
            {admin.enabled
              ? admin.waiting > 0
                ? `${admin.waiting} draf balasan menunggu keputusan anda`
                : 'Tidak ada draf balasan yang menunggu'
              : 'Komentar dan DM akun ini tidak ditarik dan tidak dibalas'}
          </span>
          {admin.enabled && admin.failed > 0 && (
            <Badge color="red">{admin.failed} balasan gagal terkirim</Badge>
          )}
        </div>
      )}
      {admin?.lastPullError && (
        <Alert variant="warning" className="mt-3">
          Tarikan komentar/DM terakhir bermasalah: {admin.lastPullError}
        </Alert>
      )}
    </Card>
  );
}
