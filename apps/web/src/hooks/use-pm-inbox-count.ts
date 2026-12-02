import { useEffect, useState } from 'react';

import { getDecisionCount } from '../services/pm-hq.service';

const POLL_MS = 60_000;
/** Dispatched by the PM HQ pages after an action, so the sidebar counter updates at once. */
export const PM_HQ_CHANGED_EVENT = 'pm-hq:changed';

export function notifyPmHqChanged(): void {
  window.dispatchEvent(new Event(PM_HQ_CHANGED_EVENT));
}

/** Open decisions in the Inbox Keputusan (null until loaded or when it cannot be read). */
export function usePmInboxCount(enabled: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const load = () =>
      getDecisionCount(controller.signal)
        .then(setCount)
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    window.addEventListener(PM_HQ_CHANGED_EVENT, load);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener(PM_HQ_CHANGED_EVENT, load);
    };
  }, [enabled]);

  return enabled ? count : null;
}
