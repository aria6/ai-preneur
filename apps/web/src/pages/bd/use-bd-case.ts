/**
 * Loads a Cek Proyeksi, polls it while the AI works on it, and wraps actions so their
 * response replaces the loaded detail.
 */
import type { BdCaseResponse } from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';

import { errorMessage } from '../../lib/errors';
import * as bdService from '../../services/bd.service';

const POLL_MS = 5_000;

export function useBdCase(id: string) {
  const [detail, setDetail] = useState<BdCaseResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setDetail(await bdService.getCase(id, signal));
        setLoadError(null);
      } catch (error) {
        if (!signal?.aborted) setLoadError(errorMessage(error));
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    bdService
      .getCase(id, controller.signal)
      .then((next) => {
        setDetail(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id]);

  const status = detail?.case.status;
  const polling = status === 'queued' || status === 'running';
  useEffect(() => {
    if (!polling) return;
    const controller = new AbortController();
    const timer = setInterval(() => void reload(controller.signal), POLL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [polling, reload]);

  const act = async (key: string, action: () => Promise<BdCaseResponse>) => {
    setActionError(null);
    setBusy(key);
    try {
      setDetail(await action());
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
