/**
 * Loads a Social Media Manager mandate, polls it while something runs in the background
 * (AI job, strategy drafting, sample renders, content production) and wraps actions so
 * their response replaces the loaded detail. Shared by the campaign detail page and the
 * "Pengaturan video" page.
 */
import type { SmMandateDetailResponse } from '@ai-preneur/shared';
import { useCallback, useEffect, useState } from 'react';

import { notifyPmHqChanged } from '../../../hooks/use-pm-inbox-count';
import { errorMessage } from '../../../lib/errors';
import * as smService from '../../../services/pm-social.service';

const POLL_MS = 5_000;

function isWorking(detail: SmMandateDetailResponse): boolean {
  return (
    detail.activeJob !== null ||
    (detail.campaign?.status === 'strategy_drafting' && detail.failure === null) ||
    detail.samples.some((sample) => sample.status === 'queued' || sample.status === 'running') ||
    detail.contents.some((c) => ['scripting', 'rendering', 'publishing'].includes(c.status))
  );
}

export function useSmMandate(projectId: string) {
  const [detail, setDetail] = useState<SmMandateDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setDetail(await smService.getMandate(projectId, signal));
        setLoadError(null);
      } catch (error) {
        if (!signal?.aborted) setLoadError(errorMessage(error));
      }
    },
    [projectId],
  );

  useEffect(() => {
    const controller = new AbortController();
    smService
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

  const act = async (key: string, action: () => Promise<SmMandateDetailResponse>) => {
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

  return { detail, loadError, actionError, busy, act };
}
