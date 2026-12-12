import { PERMISSIONS } from '@ai-preneur/shared';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '../../../components/ui/Button';
import { Alert } from '../../../components/ui/feedback';
import { SelectField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { useAuth } from '../../../hooks/use-auth';
import { errorMessage } from '../../../lib/errors';
import { InstagramConnectForm } from './InstagramConnectForm';

export interface AccountChoice {
  id: string;
  username: string | null;
  status: 'connected' | 'error';
  /** Why it cannot be taken now; null = free. */
  busyReason: string | null;
}

/**
 * Pick an Instagram account from Akun Sosial Media, or add a new one on the spot.
 * `blockBusy`: busy accounts cannot be chosen (campaigns); otherwise they only show why.
 */
export function AccountPicker({
  load,
  value,
  onChange,
  blockBusy,
  label = 'Akun Instagram',
  hint,
  placeholder = 'Pilih akun…',
}: {
  load: (signal: AbortSignal) => Promise<AccountChoice[]>;
  value: string;
  onChange: (accountId: string) => void;
  blockBusy: boolean;
  label?: string;
  hint?: ReactNode;
  placeholder?: string;
}) {
  const { can } = useAuth();
  const canAdd = can(PERMISSIONS.SOCIAL_PUBLISHER_MANAGE) || can(PERMISSIONS.SOCIAL_MANAGER_MANAGE);
  const [choices, setChoices] = useState<AccountChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((list) => {
        setChoices(list);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [load, version]);

  const unusable = (choice: AccountChoice) =>
    choice.status !== 'connected' || (blockBusy && choice.busyReason !== null);
  const selected = choices?.find((choice) => choice.id === value);

  if (error) return <Alert>{error}</Alert>;
  if (!choices) return <Spinner className="size-5 text-slate-400" />;

  return (
    <div className="space-y-1.5">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <SelectField
            label={label}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            hint={hint}
          >
            <option value="">{choices.length === 0 ? 'Belum ada akun' : placeholder}</option>
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id} disabled={unusable(choice)}>
                @{choice.username ?? '—'}
                {choice.status !== 'connected'
                  ? ' — perlu token baru'
                  : choice.busyReason
                    ? ` — ${choice.busyReason.charAt(0).toLowerCase()}${choice.busyReason.slice(1)}`
                    : ''}
              </option>
            ))}
          </SelectField>
        </div>
        {canAdd && (
          <Button
            type="button"
            variant="secondary"
            className={hint ? 'mb-6' : undefined}
            onClick={() => setAdding(true)}
          >
            <Icon name="plus" className="size-4" /> Akun baru
          </Button>
        )}
      </div>
      {selected?.busyReason && !blockBusy && (
        <p className="text-xs text-amber-700">
          {selected.busyReason}. Jadwal ide ini baru bisa dikonfirmasi setelah akun itu bebas.
        </p>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Tambah akun Instagram" size="lg">
        <InstagramConnectForm
          submitLabel="Simpan & pilih"
          onCancel={() => setAdding(false)}
          onConnected={(account) => {
            setAdding(false);
            setVersion((v) => v + 1);
            onChange(account.id);
          }}
        />
      </Modal>
    </div>
  );
}
