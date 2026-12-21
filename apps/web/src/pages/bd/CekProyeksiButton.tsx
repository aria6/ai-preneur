import { BD_NOTES_MAX, PERMISSIONS, type BdCaseItemDto, type BdCriteria } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/feedback';
import { TextAreaField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../hooks/use-auth';
import { withOrigin } from '../../lib/back-origin';
import { apiFieldErrors, errorMessage, type FieldErrors } from '../../lib/errors';
import * as bdService from '../../services/bd.service';
import { CriteriaChoice, useDefaultCriteria } from './criteria-fields';

/**
 * Bank Idea detail → BD Manager AIgent: opens the idea's latest Cek Proyeksi, or starts
 * one (the idea and its research are the input) after asking for notes and criteria.
 */
export function CekProyeksiButton({
  bankIdeaId,
  disabled,
}: {
  bankIdeaId: string;
  disabled?: boolean;
}) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const canView = can(PERMISSIONS.BD_MANAGER_VIEW);
  const canManage = can(PERMISSIONS.BD_MANAGER_MANAGE);
  const [latest, setLatest] = useState<BdCaseItemDto | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const origin = `/bank-idea/${bankIdeaId}`;

  useEffect(() => {
    if (!canView) return;
    const controller = new AbortController();
    bdService
      .listCases({ bankIdeaId }, controller.signal)
      .then((items) => setLatest(items[0] ?? null))
      .catch(() => {
        if (!controller.signal.aborted) setLatest(null);
      });
    return () => controller.abort();
  }, [bankIdeaId, canView]);

  if (!canView || latest === undefined) return null;
  if (latest)
    return (
      <Button
        variant="secondary"
        onClick={() => void navigate(withOrigin(`/bd/manager/${latest.id}`, origin))}
      >
        <Icon name="chart" className="size-4" /> Lihat Cek Proyeksi
      </Button>
    );
  if (!canManage) return null;
  return (
    <>
      <Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>
        <Icon name="chart" className="size-4" /> Cek Proyeksi
      </Button>
      {open && (
        <StartDialog
          bankIdeaId={bankIdeaId}
          onClose={() => setOpen(false)}
          onStarted={(id) => void navigate(withOrigin(`/bd/manager/${id}`, origin))}
        />
      )}
    </>
  );
}

function StartDialog({
  bankIdeaId,
  onClose,
  onStarted,
}: {
  bankIdeaId: string;
  onClose: () => void;
  onStarted: (caseId: string) => void;
}) {
  const defaults = useDefaultCriteria(true);
  const [notes, setNotes] = useState('');
  const [criteria, setCriteria] = useState<BdCriteria | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const start = async () => {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const created = await bdService.createCase({
        bankIdeaId,
        notes,
        ...(criteria ? { criteria } : {}),
      });
      onStarted(created.case.id);
    } catch (reason) {
      setFieldErrors(apiFieldErrors(reason));
      setError(errorMessage(reason));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      busy={busy}
      title="Cek Proyeksi ide ini"
      description="Ide dan hasil riset Bank Idea jadi bahan. AI menyusun model bisnis, modal, harga, proyeksi 24 bulan, dan kesimpulan sekaligus."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button loading={busy} disabled={!defaults} onClick={() => void start()}>
            <Icon name="sparkles" className="size-4" /> Mulai cek
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}

        {defaults && (
          <CriteriaChoice
            defaults={defaults}
            value={criteria}
            onChange={setCriteria}
            errors={fieldErrors}
          />
        )}
        <TextAreaField
          label="Catatan (opsional)"
          hint="Mis. aset yang sudah anda punya, modal yang siap, batasan waktu."
          rows={3}
          maxLength={BD_NOTES_MAX}
          value={notes}
          error={fieldErrors.notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
    </Modal>
  );
}
