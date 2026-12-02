/**
 * The single AI slot of the platform. Every background AI job (Bank Idea research,
 * Project Manager HQ jobs, quick drafts …) runs on the same Claude account and quota, so
 * only one may run at a time across all modules. Workers live in the one API process, so
 * an in-process slot is enough: a worker takes the slot before claiming a job and gives
 * it back when the job ends. A worker that finds the slot taken simply tries again on its
 * next poll.
 *
 * Interactive requests (someone waiting on a form) ask for priority: while one waits,
 * background workers do not take the slot, so the request runs as soon as the current
 * job ends.
 */
export interface AiSlotStatus {
  owner: string;
  /** What the holder is doing, in words for the UI (e.g. "Riset Bank Idea: Akuaponik"). */
  label: string;
  since: Date;
}

export interface AiSlot {
  /**
   * Takes the slot for `owner`; returns its release function, or null when taken
   * (or, for background callers, when a priority request is waiting).
   */
  tryAcquire(owner: string, options?: { priority?: boolean }): (() => void) | null;
  /** Describes what the current holder is doing (shown to whoever waits). */
  describe(release: () => void, label: string): void;
  /** Registers a waiting interactive request; returns its unregister function. */
  requestPriority(): () => void;
  /** Who holds the slot right now, or null. */
  status(): AiSlotStatus | null;
}

export function createAiSlot(): AiSlot {
  let current: (AiSlotStatus & { release: () => void }) | null = null;
  let priorityWaiting = 0;

  return {
    tryAcquire(owner, options = {}) {
      if (current) return null;
      if (priorityWaiting > 0 && !options.priority) return null;
      const release = () => {
        // A stale release (already released) must not free someone else's hold.
        if (current?.release === release) current = null;
      };
      current = { owner, label: owner, since: new Date(), release };
      return release;
    },
    describe(release, label) {
      if (current?.release === release) current.label = label;
    },
    requestPriority() {
      priorityWaiting += 1;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        priorityWaiting -= 1;
      };
    },
    status() {
      return current ? { owner: current.owner, label: current.label, since: current.since } : null;
    },
  };
}
