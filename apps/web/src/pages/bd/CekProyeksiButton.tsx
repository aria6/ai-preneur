import { PERMISSIONS, type BdCaseItemDto } from '@ai-preneur/shared';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { useAuth } from '../../hooks/use-auth';
import { withOrigin } from '../../lib/back-origin';
import { errorMessage } from '../../lib/errors';
import * as bdService from '../../services/bd.service';

/**
 * Bank Idea detail → BD Manager AIgent: opens the idea's latest Cek Proyeksi, or starts
 * one (the idea and its research are the input).
 */
export function CekProyeksiButton({
  bankIdeaId,
  disabled,
  onError,
}: {
  bankIdeaId: string;
  disabled?: boolean;
  onError: (message: string) => void;
}) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const canView = can(PERMISSIONS.BD_MANAGER_VIEW);
  const canManage = can(PERMISSIONS.BD_MANAGER_MANAGE);
  const [latest, setLatest] = useState<BdCaseItemDto | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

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
        onClick={() =>
          void navigate(withOrigin(`/bd/manager/${latest.id}`, `/bank-idea/${bankIdeaId}`))
        }
      >
        <Icon name="chart" className="size-4" /> Lihat Cek Proyeksi
      </Button>
    );
  if (!canManage) return null;
  return (
    <Button
      variant="secondary"
      loading={busy}
      disabled={disabled}
      onClick={async () => {
        setBusy(true);
        try {
          const created = await bdService.createCase({ bankIdeaId });
          void navigate(withOrigin(`/bd/manager/${created.case.id}`, `/bank-idea/${bankIdeaId}`));
        } catch (error) {
          onError(errorMessage(error));
          setBusy(false);
        }
      }}
    >
      <Icon name="chart" className="size-4" /> Cek Proyeksi
    </Button>
  );
}
