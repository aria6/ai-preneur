import { PM_COMMAND_MAX_LENGTH, type PmDraftDto, type PmDraftResult } from '@ai-preneur/shared';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/feedback';
import { TextAreaField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { errorMessage } from '../../lib/errors';
import * as pmService from '../../services/pm-hq.service';

const POLL_MS = 1_500;

function minutesSince(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  return minutes < 1 ? 'baru mulai' : `berjalan ${minutes} menit`;
}

/**
 * "Perintah" box: the owner writes a free-form instruction, the AI turns it into title,
 * goal, objective and duration (shown as a queue status while the AI is busy elsewhere).
 */
export function CommandDraft({
  command,
  onCommandChange,
  bankIdeaId,
  onResult,
  disabled,
}: {
  command: string;
  onCommandChange: (value: string) => void;
  bankIdeaId: string | null;
  onResult: (result: PmDraftResult) => void;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState<PmDraftDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  });

  const active = draft?.status === 'queued' || draft?.status === 'running';
  const activeId = active ? draft.id : null;

  // Poll the draft while it waits or runs.
  useEffect(() => {
    if (!activeId) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      pmService
        .getDraft(activeId, controller.signal)
        .then((next) => {
          setDraft(next);
          if (next.status === 'done' && next.result) onResultRef.current(next.result);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setError(errorMessage(err));
          setDraft(null);
        });
    }, POLL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [activeId]);

  // Leaving the page cancels a draft still waiting/running.
  const activeRef = useRef<string | null>(null);
  useEffect(() => {
    activeRef.current = activeId;
  }, [activeId]);
  useEffect(
    () => () => {
      if (activeRef.current) void pmService.cancelDraft(activeRef.current).catch(() => undefined);
    },
    [],
  );

  const generate = async () => {
    setError(null);
    setStarting(true);
    try {
      const started = await pmService.startDraft({ command: command.trim(), bankIdeaId });
      setDraft(started);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const cancel = () => {
    if (draft) void pmService.cancelDraft(draft.id).catch(() => undefined);
    setDraft(null);
  };

  return (
    <div className="space-y-3">
      <TextAreaField
        label="Perintah"
        value={command}
        rows={4}
        maxLength={PM_COMMAND_MAX_LENGTH}
        disabled={disabled || active}
        placeholder="Contoh: Cek exposure-nya di Instagram, buatin akun. Bikin konten campaign 28 hari, lihat bagus nggak ketertarikan penonton terhadap materi ini, dan kalau ada ketertarikan, di mana."
        hint="Tulis bebas. AI mengubahnya jadi judul, sasaran, objektif, dan durasi yang bisa anda ubah. Perintah ini juga ikut dibaca AI saat menyusun charter."
        onChange={(event) => onCommandChange(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          onClick={() => void generate()}
          loading={starting}
          disabled={disabled || active || !command.trim()}
        >
          <Icon name="sparkles" className="size-4" /> Generate sasaran & objektif
        </Button>
        {active && (
          <Button variant="ghost" onClick={cancel}>
            Batal
          </Button>
        )}
      </div>

      {draft?.status === 'queued' && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Spinner className="mt-0.5 size-4 shrink-0" />
          <span>
            {draft.waitingFor ? (
              <>
                Antre — AI sedang dipakai untuk <strong>{draft.waitingFor.label}</strong> (
                {minutesSince(draft.waitingFor.since)}). Generate otomatis mulai begitu selesai.
              </>
            ) : (
              'Antre — menunggu giliran AI…'
            )}
          </span>
        </div>
      )}
      {draft?.status === 'running' && (
        <div className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-800">
          <Spinner className="size-4" /> Menyusun sasaran & objektif…
        </div>
      )}
      {draft?.status === 'done' && draft.result && (
        <Alert variant="success">
          Judul, sasaran, objektif, dan durasi sudah diisi — cek dan edit di bawah.
          {draft.result.notes.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {draft.result.notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}
      {draft?.status === 'failed' && <Alert>{draft.error ?? 'Generate gagal. Coba lagi.'}</Alert>}
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
