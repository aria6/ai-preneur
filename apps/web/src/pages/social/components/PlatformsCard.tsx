import {
  AVAILABLE_SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  type BatchDetailDto,
  type SocialAccountDto,
  type SocialPlatform,
} from '@ai-preneur/shared';
import { useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge, Card } from '../../../components/ui/feedback';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { cn } from '../../../lib/cn';
import { apiFieldErrors, errorMessage } from '../../../lib/errors';
import * as accountsService from '../../../services/social-accounts.service';
import * as socialService from '../../../services/social.service';
import { AccountPicker, type AccountChoice } from '../accounts/AccountPicker';
import { PLATFORM_SHORT } from './PlatformChip';

const loadChoices = async (signal: AbortSignal): Promise<AccountChoice[]> =>
  (await accountsService.listAccounts(signal))
    .filter((account) => account.platform === 'instagram')
    .map((account) => ({
      id: account.id,
      username: account.username,
      status: account.status,
      busyReason: account.usage.busyReason,
    }));

/** The idea's Instagram account: chosen from Akun Sosial Media (or added there). */
function InstagramAccountPanel({
  batch,
  account,
  editable,
  onChange,
  onNotice,
}: {
  batch: BatchDetailDto;
  account: SocialAccountDto | undefined;
  editable: boolean;
  onChange: (batch: BatchDetailDto) => void;
  onNotice: (message: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);

  const link = async (accountId: string) => {
    if (!accountId) return;
    setError(null);
    setSaving(true);
    try {
      onChange(await socialService.linkAccount(batch.id, 'instagram', accountId));
      setPicking(false);
      onNotice('Akun Instagram ide ini diperbarui.');
    } catch (err) {
      setError(apiFieldErrors(err).accountId ?? errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const unlink = async () => {
    setSaving(true);
    try {
      onChange(await socialService.unlinkAccount(batch.id, 'instagram'));
      onNotice('Akun Instagram dilepas dari ide ini.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
      setConfirmUnlink(false);
    }
  };

  const picker = (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-200 p-3">
      <AccountPicker
        load={loadChoices}
        value=""
        onChange={(accountId) => void link(accountId)}
        blockBusy={false}
        placeholder="Pilih akun untuk ide ini…"
        hint={
          <>
            Akun dikelola di{' '}
            <Link to="/social/accounts" className="underline">
              Akun Sosial Media
            </Link>
            .
          </>
        }
      />
      {saving && <Spinner className="size-4 text-slate-400" />}
      {error && <p className="text-xs text-red-600">{error}</p>}
      {account && (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => setPicking(false)}>
            Batal
          </Button>
        </div>
      )}
    </div>
  );

  if (!account) {
    if (!editable)
      return <p className="mt-3 text-sm text-slate-500">Belum ada akun Instagram untuk ide ini.</p>;
    return picker;
  }
  if (picking && editable) return picker;

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900">
          @{account.username ?? account.externalAccountId}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <Badge color={account.status === 'connected' ? 'green' : 'red'}>
            {account.status === 'connected' ? 'Terhubung' : 'Perlu token baru'}
          </Badge>
          {account.accountType && (
            <span>Akun {account.accountType.toLowerCase().replace('_', ' ')}</span>
          )}
        </p>
        {account.lastError && <p className="mt-1 text-xs text-red-600">{account.lastError}</p>}
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
      {editable && (
        <div className="flex gap-1">
          <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>
            Ganti akun
          </Button>
          <Button variant="dangerGhost" size="sm" onClick={() => setConfirmUnlink(true)}>
            Lepas
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirmUnlink}
        title="Lepas akun Instagram dari ide ini?"
        message="Akunnya tetap tersimpan di Akun Sosial Media; hanya ide ini yang tidak lagi memakainya."
        confirmLabel="Lepas"
        loading={saving}
        onConfirm={() => void unlink()}
        onClose={() => setConfirmUnlink(false)}
      />
    </div>
  );
}

export function PlatformsCard({
  batch,
  canManage,
  onChange,
  onNotice,
}: {
  batch: BatchDetailDto;
  canManage: boolean;
  onChange: (batch: BatchDetailDto) => void;
  onNotice: (message: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<SocialPlatform | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<SocialPlatform | null>(null);

  // Selesai may change too: saving makes it Draft again.
  const changeable = batch.status === 'draft' || batch.status === 'completed';
  const editable = canManage && changeable && batch.archivedAt === null;

  const setPlatform = async (platform: SocialPlatform, checked: boolean) => {
    const platforms = checked
      ? [...batch.platforms, platform]
      : batch.platforms.filter((p) => p !== platform);
    setError(null);
    setSaving(platform);
    try {
      onChange(await socialService.updateBatch(batch.id, { platforms }));
    } catch (err) {
      setError(apiFieldErrors(err).platforms ?? errorMessage(err));
    } finally {
      setSaving(null);
      setConfirmRemove(null);
    }
  };

  const onToggle = (platform: SocialPlatform, checked: boolean) => {
    const connected = batch.accounts.some((account) => account.platform === platform);
    if (!checked && connected) setConfirmRemove(platform);
    else void setPlatform(platform, checked);
  };

  return (
    <Card>
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-base font-semibold">Media sosial</h2>
        <p className="text-sm text-slate-500">
          Pilih tujuan unggah dan akun yang dipakai untuk setiap media sosial.
        </p>
      </div>
      <div className="space-y-3 px-5 py-4">
        {error && <Alert>{error}</Alert>}
        {!changeable && canManage && batch.archivedAt === null && (
          <Alert variant="info">
            Media sosial dan akun hanya bisa diubah saat Draft atau Selesai.
          </Alert>
        )}
        <ul className="space-y-3">
          {SOCIAL_PLATFORMS.map((platform) => {
            const available = AVAILABLE_SOCIAL_PLATFORMS.includes(platform);
            const checked = batch.platforms.includes(platform);
            const account = batch.accounts.find((a) => a.platform === platform);
            return (
              <li
                key={platform}
                className={cn(
                  'rounded-lg border p-3',
                  checked ? 'border-primary-200 bg-primary-50/40' : 'border-slate-200',
                )}
              >
                <label
                  className={cn(
                    'flex items-center gap-3',
                    editable && available ? 'cursor-pointer' : 'cursor-default',
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-4 rounded border-slate-300 accent-primary-600"
                    checked={checked}
                    disabled={!editable || !available || saving !== null}
                    onChange={(event) => onToggle(platform, event.target.checked)}
                  />
                  <span className="flex size-7 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600">
                    {PLATFORM_SHORT[platform]}
                  </span>
                  <span className="flex-1 text-sm font-medium text-slate-800">
                    {SOCIAL_PLATFORM_LABELS[platform]}
                  </span>
                  {!available && <Badge>Segera hadir</Badge>}
                </label>
                {checked && platform === 'instagram' && (
                  <InstagramAccountPanel
                    batch={batch}
                    account={account}
                    editable={editable}
                    onChange={onChange}
                    onNotice={onNotice}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <ConfirmDialog
        open={confirmRemove !== null}
        title="Hapus media sosial ini?"
        message="Akun media sosial ini dilepas dari ide ini (akunnya tetap tersimpan di Akun Sosial Media)."
        confirmLabel="Hapus"
        loading={saving !== null}
        onConfirm={() => confirmRemove && void setPlatform(confirmRemove, false)}
        onClose={() => setConfirmRemove(null)}
      />
    </Card>
  );
}
