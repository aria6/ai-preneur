import type { SmAdminStatusDto } from '@ai-preneur/shared';
import { Link } from 'react-router';

import { Alert, Badge, Card } from '../../../components/ui/feedback';
import { ORIGIN_PARAM } from '../admin/admin-origin';

/** Admin Sosmed on the campaign's account: state, what waits for the owner, a link to it. */
export function AdminSosmedCard({
  status,
  canOpen,
  projectId,
}: {
  status: SmAdminStatusDto;
  canOpen: boolean;
  /** The campaign page: Admin Sosmed's "Kembali" returns here. */
  projectId: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-slate-900">Admin Sosmed</h2>
            <Badge color={status.enabled ? 'green' : 'gray'}>
              {status.enabled ? 'Aktif' : 'Mati'}
            </Badge>
            {status.enabled && (
              <Badge color={status.autoEnabled ? 'violet' : 'gray'}>
                Mode Otomatis {status.autoEnabled ? 'menyala' : 'mati'}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {status.enabled
              ? status.waiting > 0
                ? `${status.waiting} draf balasan komentar/DM menunggu keputusan anda.`
                : 'Tidak ada draf balasan yang menunggu keputusan anda.'
              : 'Komentar dan DM akun ini tidak ditarik dan tidak dibalas.'}
            {status.enabled && status.failed > 0 && ` ${status.failed} balasan gagal terkirim.`}
          </p>
        </div>
        {canOpen && (
          <Link
            to={`/social/admin/${status.accountId}?${new URLSearchParams({ [ORIGIN_PARAM]: `/social/manager/${projectId}` }).toString()}`}
            className="text-sm font-medium text-primary-700 hover:underline"
          >
            Buka Admin Sosmed
          </Link>
        )}
      </div>
      {status.lastPullError && (
        <Alert variant="warning" className="mt-3">
          Tarikan komentar/DM terakhir bermasalah: {status.lastPullError}
        </Alert>
      )}
    </Card>
  );
}
