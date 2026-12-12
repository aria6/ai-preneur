import { PERMISSIONS, type SocialAccountItemDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge, Card, EmptyState, PageHeader } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as accountsService from '../../../services/social-accounts.service';
import { InstagramConnectForm } from './InstagramConnectForm';

function AccountCard({
  account,
  canManage,
  onReconnect,
  onRemove,
}: {
  account: SocialAccountItemDto;
  canManage: boolean;
  onReconnect: () => void;
  onRemove: () => void;
}) {
  const { usage } = account;
  return (
    <Card className="space-y-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold text-slate-900">
              @{account.username ?? account.externalAccountId}
            </span>
            <Badge color="violet">Instagram</Badge>
            <Badge color={account.status === 'connected' ? 'green' : 'red'}>
              {account.status === 'connected' ? 'Terhubung' : 'Perlu token baru'}
            </Badge>
            {usage.busyReason && <Badge color="amber">Sedang dipakai</Badge>}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Ditambahkan {formatDateTime(account.connectedAt)}
            {account.tokenExpiresAt &&
              ` · token berlaku s.d. ${formatDateTime(account.tokenExpiresAt)}`}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-1">
            <Button variant="secondary" size="sm" onClick={onReconnect}>
              <Icon name="refresh" className="size-4" /> Token baru
            </Button>
            <Button
              variant="dangerGhost"
              size="sm"
              onClick={onRemove}
              disabled={usage.ideas.length > 0 || usage.busyReason !== null}
              title={
                usage.ideas.length > 0 || usage.busyReason
                  ? 'Akun yang masih dipakai tidak bisa dihapus'
                  : undefined
              }
            >
              <Icon name="trash" className="size-4" />
            </Button>
          </div>
        )}
      </div>
      {account.lastError && <p className="text-xs text-red-600">{account.lastError}</p>}
      {usage.busyReason && <p className="text-xs text-amber-700">{usage.busyReason}.</p>}
      <p className="text-xs text-slate-600">
        {usage.ideas.length === 0 ? (
          'Belum dipakai ide Publisher.'
        ) : (
          <>
            Dipakai di Publisher:{' '}
            {usage.ideas.map((idea, index) => (
              <span key={idea.id}>
                {index > 0 && ', '}
                <Link
                  to={`/social/publisher/${idea.id}`}
                  className="text-primary-700 hover:underline"
                >
                  Ide #{idea.ideaNumber} {idea.title}
                </Link>
              </span>
            ))}
          </>
        )}
      </p>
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
        <div className="space-y-3">
          {items.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              canManage={canManage}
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
