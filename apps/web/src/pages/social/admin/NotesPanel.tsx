import { ADMIN_NOTES_MAX, type AdminAccountDto } from '@ai-preneur/shared';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Alert, Card } from '../../../components/ui/feedback';
import { TextAreaField } from '../../../components/ui/fields';
import { Icon } from '../../../components/ui/Icon';
import { Spinner } from '../../../components/ui/Spinner';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as adminService from '../../../services/social-admin.service';

const PLACEHOLDER = `Produk/layanan
- ...

Harga dan cara order
- ...

FAQ
- ...

Gaya bahasa
- santai, panggil "kak", emoji secukupnya

Larangan
- jangan janji diskon`;

/** Catatan Akun: what the AI may say when it answers comments and DMs. */
export function NotesPanel({
  account,
  canManage,
  onChanged,
}: {
  account: AdminAccountDto;
  canManage: boolean;
  onChanged: (account: AdminAccountDto) => void;
}) {
  const { admin } = account;
  // The owner's unsaved text; null = show the server's (e.g. a finished AI draft).
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? admin.notes;
  const dirty = edited !== null;
  const [busy, setBusy] = useState<'save' | 'draft' | null>(null);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const working = admin.notesStatus === 'queued' || admin.notesStatus === 'running';

  const save = async () => {
    setBusy('save');
    setStatus(null);
    try {
      const updated = await adminService.saveAdminNotes(account.id, text);
      setEdited(null);
      onChanged(updated);
      setStatus({ type: 'success', message: 'Catatan Akun disimpan.' });
    } catch (error) {
      setStatus({ type: 'error', message: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  const draft = async () => {
    setBusy('draft');
    setStatus(null);
    try {
      onChanged(await adminService.draftAdminNotes(account.id));
      setEdited(null);
    } catch (error) {
      setStatus({ type: 'error', message: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="max-w-3xl">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-base font-semibold">Catatan Akun</h2>
        <p className="text-sm text-slate-500">
          Contekan untuk AI saat membalas: produk, harga, cara order, FAQ, gaya bahasa, dan
          larangan. Yang tidak ada di sini tidak akan dikarang AI; pesannya ditandai &ldquo;Perlu
          jawaban Anda&rdquo;.
        </p>
      </div>
      <div className="space-y-4 px-5 py-4">
        {working && (
          <Alert variant="info">
            <span className="flex items-center gap-2">
              <Spinner className="size-4" /> AI sedang menulis draf Catatan Akun dari data campaign
              dan komentar/DM yang masuk…
            </span>
          </Alert>
        )}
        {admin.notesStatus === 'failed' && admin.notesError && (
          <Alert>Draf AI gagal: {admin.notesError}</Alert>
        )}
        {admin.notesSource === 'ai' && !working && admin.notes && (
          <Alert variant="warning">
            Ini draf dari AI. Lengkapi bagian bertanda [isi: ...], koreksi yang keliru, lalu simpan.
          </Alert>
        )}
        {status && <Alert variant={status.type}>{status.message}</Alert>}
        <TextAreaField
          label="Isi catatan"
          rows={16}
          value={text}
          onChange={(event) => {
            setEdited(event.target.value);
          }}
          maxLength={ADMIN_NOTES_MAX}
          placeholder={PLACEHOLDER}
          disabled={!canManage || working}
          hint={
            admin.notesUpdatedAt
              ? `Terakhir diubah ${formatDateTime(admin.notesUpdatedAt)} · ${text.length.toLocaleString('id-ID')}/${ADMIN_NOTES_MAX.toLocaleString('id-ID')} karakter`
              : undefined
          }
        />
      </div>
      {canManage && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">
          <Button
            variant="secondary"
            onClick={() => void draft()}
            loading={busy === 'draft'}
            disabled={busy !== null || working}
          >
            <Icon name="sparkles" className="size-4" />
            {admin.notes ? 'Lengkapi dengan AI' : 'Buat draf dengan AI'}
          </Button>
          <Button
            onClick={() => void save()}
            loading={busy === 'save'}
            disabled={busy !== null || working || (!dirty && admin.notesSource === 'owner')}
          >
            Simpan
          </Button>
        </div>
      )}
    </Card>
  );
}
