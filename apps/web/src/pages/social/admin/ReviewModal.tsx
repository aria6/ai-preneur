import { ADMIN_REPLY_MAX, type AdminItemDetailResponse } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Alert, Badge } from '../../../components/ui/feedback';
import { TextAreaField } from '../../../components/ui/fields';
import { Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { cn } from '../../../lib/cn';
import { errorMessage } from '../../../lib/errors';
import { formatDateTime } from '../../../lib/format';
import * as adminService from '../../../services/social-admin.service';
import { deadlineText, KindBadge, LabelBadge, StatusBadge, timeOfDay } from './admin-ui';

const EDITABLE = ['review', 'needs_owner', 'not_needed', 'failed', 'skipped'] as const;

/** One comment/DM: its thread, the AI's draft, and the owner's decision. */
export function ReviewModal({
  itemId,
  canManage,
  onClose,
  onChanged,
}: {
  itemId: string;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<AdminItemDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Mounted per item (keyed by the page), so the state above starts fresh for each one.
  useEffect(() => {
    const controller = new AbortController();
    adminService
      .getAdminItem(itemId, controller.signal)
      .then((result) => {
        setDetail(result);
        setText(result.item.finalText ?? result.item.draft ?? '');
        setShowNote(result.item.status === 'needs_owner');
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [itemId]);

  const run = async (name: string, action: () => Promise<unknown>) => {
    setBusy(name);
    setActionError(null);
    try {
      await action();
      onChanged();
      onClose();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const item = detail?.item;
  const editable = Boolean(
    item && canManage && (EDITABLE as readonly string[]).includes(item.status),
  );
  const deadline = item ? deadlineText(item.replyDeadline) : null;
  // Once pulled back from Instagram the sent reply is in the thread: don't show it twice.
  const replyInThread = Boolean(
    item?.status === 'sent' &&
    item.finalText &&
    detail?.context.some(
      (line) => line.isFromAccount && line.text.trim() === item.finalText!.trim(),
    ),
  );

  const footer = item && canManage && (
    <>
      {editable && item.status !== 'skipped' && (
        <Button
          variant="ghost"
          onClick={() => void run('skip', () => adminService.skipAdminItem(item.id))}
          loading={busy === 'skip'}
          disabled={busy !== null}
        >
          Lewati
        </Button>
      )}
      {editable && (
        <Button
          variant="secondary"
          onClick={() =>
            showNote
              ? void run('redraft', () => adminService.redraftAdminItem(item.id, note.trim()))
              : setShowNote(true)
          }
          loading={busy === 'redraft'}
          disabled={busy !== null}
        >
          {showNote ? 'Buat draf ulang' : 'Minta draf ulang'}
        </Button>
      )}
      {editable && (
        <Button
          variant="secondary"
          onClick={() => void run('now', () => adminService.approveAdminItem(item.id, text, true))}
          loading={busy === 'now'}
          disabled={busy !== null || !text.trim() || text.length > ADMIN_REPLY_MAX}
          title="Kirim langsung tanpa jeda acak"
        >
          Kirim sekarang
        </Button>
      )}
      {editable && (
        <Button
          onClick={() => void run('approve', () => adminService.approveAdminItem(item.id, text))}
          loading={busy === 'approve'}
          disabled={busy !== null || !text.trim() || text.length > ADMIN_REPLY_MAX}
        >
          {item.status === 'failed' ? 'Kirim ulang' : 'Setujui & kirim'}
        </Button>
      )}
      {item.status === 'approved' && (
        <Button
          variant="secondary"
          onClick={() => void run('unapprove', () => adminService.unapproveAdminItem(item.id))}
          loading={busy === 'unapprove'}
          disabled={busy !== null}
        >
          Batal kirim
        </Button>
      )}
      {item.status === 'approved' && (
        <Button
          onClick={() => void run('now', () => adminService.sendAdminItemNow(item.id))}
          loading={busy === 'now'}
          disabled={busy !== null}
          title="Kirim langsung tanpa menunggu jadwal"
        >
          Kirim sekarang
        </Button>
      )}
    </>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={item ? `@${item.username ?? 'tidak diketahui'}` : 'Pesan'}
      size="lg"
      busy={busy !== null}
      footer={footer || undefined}
    >
      {loadError ? (
        <Alert>{loadError}</Alert>
      ) : !detail || !item ? (
        <div className="flex justify-center py-12 text-slate-400">
          <Spinner className="size-6" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <KindBadge kind={item.kind} />
            <LabelBadge label={item.label} />
            <StatusBadge status={item.status} />
            {item.autoApproved && <Badge color="green">Otomatis</Badge>}
            {item.confidence === 'low' && item.status === 'review' && (
              <Badge color="amber">AI ragu</Badge>
            )}
            {deadline && item.status !== 'sent' && item.status !== 'expired' && (
              <span className="text-xs text-amber-700">{deadline}</span>
            )}
            {item.status === 'sent' && item.sentAt && (
              <span className="text-xs text-slate-500">{formatDateTime(item.sentAt)}</span>
            )}
          </div>

          {item.post && (
            <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
              {item.post.thumbnailUrl && (
                <img
                  src={item.post.thumbnailUrl}
                  alt=""
                  className="size-10 shrink-0 rounded object-cover"
                  // Instagram thumbnail links expire: hide a broken one.
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              )}
              <p className="min-w-0 flex-1 truncate text-xs text-slate-500">
                {item.post.caption || 'Postingan tanpa caption'}
              </p>
              {item.post.permalink && (
                <a
                  href={item.post.permalink}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-xs font-medium text-primary-700 hover:underline"
                >
                  Buka postingan ↗
                </a>
              )}
            </div>
          )}

          <ol className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-100 p-3">
            {detail.context.map((line, index) => (
              <li
                key={index}
                className={cn('flex', line.isFromAccount ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3 py-2 text-sm',
                    line.isFromAccount
                      ? 'bg-primary-600 text-white'
                      : line.isTarget
                        ? 'bg-amber-50 text-slate-900 ring-1 ring-amber-300'
                        : 'bg-slate-100 text-slate-800',
                  )}
                >
                  {!line.isFromAccount && (
                    <p className="text-[11px] font-medium opacity-70">
                      @{line.username ?? 'tidak diketahui'}
                    </p>
                  )}
                  <p className="break-words whitespace-pre-line">{line.text}</p>
                  <p className="mt-1 text-[11px] opacity-70">{formatDateTime(line.at)}</p>
                </div>
              </li>
            ))}
          </ol>

          {item.aiNote && (
            <Alert variant={item.status === 'needs_owner' ? 'warning' : 'info'}>
              {item.status === 'needs_owner' ? 'AI butuh info: ' : 'Catatan AI: '}
              {item.aiNote}
            </Alert>
          )}
          {item.errorMessage && item.status !== 'sent' && <Alert>{item.errorMessage}</Alert>}

          {item.status === 'pending' || item.status === 'drafting' ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Spinner className="size-4" /> AI sedang menyiapkan draf balasan…
            </p>
          ) : editable ? (
            <>
              <TextAreaField
                label="Balasan"
                rows={4}
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={ADMIN_REPLY_MAX}
                hint={
                  item.status === 'not_needed'
                    ? 'AI menilai ini tidak perlu dibalas. Tulis balasan bila tetap ingin membalas.'
                    : 'Ubah seperlunya. Setelah disetujui, balasan dikirim dengan jeda acak beberapa menit agar tidak terlihat otomatis.'
                }
              />
              {showNote && (
                <TextAreaField
                  label={
                    item.status === 'needs_owner'
                      ? 'Jawaban Anda untuk AI (opsional)'
                      : 'Arahan untuk draf baru (opsional)'
                  }
                  rows={2}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={1000}
                  placeholder={
                    item.status === 'needs_owner'
                      ? 'mis. harganya 150rb, kirim dari Bandung'
                      : 'mis. lebih singkat, tanpa emoji'
                  }
                />
              )}
            </>
          ) : (
            (item.finalText || item.draft) &&
            !replyInThread && (
              <div className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <p className="text-xs text-slate-500">
                  {item.status === 'approved'
                    ? `Akan dikirim sekitar pukul ${timeOfDay(item.sendAfter)}`
                    : item.status === 'sent'
                      ? `Terkirim ${formatDateTime(item.sentAt)}`
                      : 'Balasan'}
                </p>
                <p className="mt-1 whitespace-pre-line text-slate-800">
                  {item.finalText ?? item.draft}
                </p>
              </div>
            )
          )}
          {actionError && <Alert>{actionError}</Alert>}
        </div>
      )}
    </Modal>
  );
}
