/**
 * Loads a BD Manager mandate, polls it while the AI works on the case, and wraps actions
 * so their response replaces the loaded detail.
 */
import type { BdMandateDetailResponse } from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';

import { notifyPmHqChanged } from '../../hooks/use-pm-inbox-count';
import { errorMessage } from '../../lib/errors';
import * as bdService from '../../services/pm-bd.service';

const POLL_MS = 5_000;

const isWorking = (detail: BdMandateDetailResponse) =>
  detail.activeJob !== null ||
  (detail.caseDetail?.status === 'drafting' && detail.failure === null);

export function useBdMandate(projectId: string) {
  const [detail, setDetail] = useState<BdMandateDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setDetail(await bdService.getMandate(projectId, signal));
        setLoadError(null);
      } catch (error) {
        if (!signal?.aborted) setLoadError(errorMessage(error));
      }
    },
    [projectId],
  );

  useEffect(() => {
    const controller = new AbortController();
    bdService
      .getMandate(projectId, controller.signal)
      .then((next) => {
        setDetail(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [projectId]);

  const polling = detail !== null && isWorking(detail);
  useEffect(() => {
    if (!polling) return;
    const controller = new AbortController();
    const timer = setInterval(() => void reload(controller.signal), POLL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [polling, reload]);

  const act = async (key: string, action: () => Promise<BdMandateDetailResponse>) => {
    setActionError(null);
    setBusy(key);
    try {
      setDetail(await action());
      notifyPmHqChanged();
      return true;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
    } finally {
      setBusy(null);
    }
  };

  return { detail, loadError, actionError, setActionError, busy, act };
}
