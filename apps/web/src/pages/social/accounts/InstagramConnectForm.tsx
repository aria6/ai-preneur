import {
  connectInstagramRequestSchema,
  type InstagramAccountOption,
  type SocialAccountItemDto,
} from '@ai-preneur/shared';
import { useState, type FormEvent } from 'react';

import { Button } from '../../../components/ui/Button';
import { PasswordField, SelectField } from '../../../components/ui/fields';
import { apiFieldErrors, errorMessage, zodFieldErrors } from '../../../lib/errors';
import * as accountsService from '../../../services/social-accounts.service';

/**
 * Adds an Instagram account to Akun Sosial Media (or gives an existing one a new token):
 * paste a token → "Tes & simpan" → pick the account when the token reaches several.
 * Used by the Akun Sosial Media page, Publisher ideas and Social Media Manager.
 */
export function InstagramConnectForm({
  onConnected,
  onCancel,
  submitLabel = 'Simpan akun',
}: {
  onConnected: (account: SocialAccountItemDto) => void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Accounts of a token that reaches several (business portfolio); null = not tested yet. */
  const [options, setOptions] = useState<InstagramAccountOption[] | null>(null);
  const [selectedId, setSelectedId] = useState('');

  const changeToken = (value: string) => {
    setToken(value);
    setOptions(null);
    setSelectedId('');
  };

  const finish = async (accessToken: string, instagramAccountId?: string) => {
    const account = await accountsService.connectInstagram(accessToken, instagramAccountId);
    changeToken('');
    onConnected(account);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = connectInstagramRequestSchema.safeParse({ accessToken: token });
    if (!parsed.success) {
      setError(zodFieldErrors(parsed.error).accessToken ?? 'Access token tidak valid.');
      return;
    }
    if (options && !selectedId) {
      setError('Pilih akun Instagram yang akan disimpan.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const { accessToken } = parsed.data;
      if (options) {
        await finish(accessToken, selectedId);
        return;
      }
      const found = await accountsService.lookupInstagram(accessToken);
      const [only] = found;
      if (found.length === 1 && only) {
        await finish(accessToken, only.id);
        return;
      }
      setOptions(found);
      setSelectedId(found[0]?.id ?? '');
    } catch (err) {
      const fields = apiFieldErrors(err);
      setError(fields.accessToken ?? fields.instagramAccountId ?? errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <PasswordField
        label="Access token Instagram"
        autoComplete="off"
        value={token}
        onChange={(event) => changeToken(event.target.value)}
        error={options ? undefined : (error ?? undefined)}
        hint="Token disimpan terenkripsi dan tidak pernah ditampilkan lagi. Akun yang sudah ada cukup diperbarui tokennya."
      />
      {options && (
        <SelectField
          label="Akun Instagram"
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
          error={error ?? undefined}
          hint="Token ini bisa mengakses beberapa akun. Pilih akun yang disimpan."
        >
          <option value="" disabled>
            Pilih akun…
          </option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              @{option.username}
              {option.existingAccountId ? ' — sudah ada, tokennya diperbarui' : ''}
            </option>
          ))}
        </SelectField>
      )}
      <details className="text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-primary-700">
          Cara mendapatkan access token
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Pastikan akun Instagram berjenis Profesional (Bisnis atau Kreator).</li>
          <li>
            Buat business portfolio di Meta Business Suite, lalu tambahkan akun Instagram ke
            portfolio tersebut.
          </li>
          <li>
            Di Meta for Developers, buat app dengan kasus penggunaan &quot;Kelola pesan &amp; konten
            di Instagram&quot; dan hubungkan ke business portfolio.
          </li>
          <li>
            Buka Kasus penggunaan → Sesuaikan → API setup with Unified login, lalu buat konfigurasi
            (token pengguna sistem, tidak kedaluwarsa, aset akun Instagram, izin instagram_basic,
            instagram_content_publish, instagram_manage_insights, instagram_manage_comments, dan
            instagram_manage_messages).
          </li>
          <li>
            Tambahkan akun sebagai Penguji Instagram di Peran aplikasi, lalu terima undangannya di
            instagram.com/accounts/manage_access.
          </li>
          <li>Di langkah &quot;Buat token akses&quot;, klik Tambahkan akun lalu buat token.</li>
          <li>
            Salin token (berawalan EAA…), tempel di sini, lalu klik Tes & simpan. Token lama dari
            &quot;API dengan login Instagram&quot; (berawalan IG…) juga tetap bisa dipakai.
          </li>
        </ol>
      </details>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
            Batal
          </Button>
        )}
        <Button type="submit" size="sm" loading={saving}>
          {options ? submitLabel : 'Tes & simpan'}
        </Button>
      </div>
    </form>
  );
}
