/**
 * The single AI slot of the platform. Every background AI job (Bank Idea research,
 * Project Manager HQ jobs, …) runs on the same Claude account and quota, so only one
 * may run at a time across all modules. Workers live in the one API process, so an
 * in-process slot is enough: a worker takes the slot before claiming a job and gives
 * it back when the job ends. A worker that finds the slot taken simply tries again
 * on its next poll.
 */
export interface AiSlot {
  /** Takes the slot for `owner`; returns its release function, or null when taken. */
  tryAcquire(owner: string): (() => void) | null;
  /** Who holds the slot right now (for logs/status), or null. */
  holder(): string | null;
}

export function createAiSlot(): AiSlot {
  let current: { owner: string; token: symbol } | null = null;

  return {
    tryAcquire(owner) {
      if (current) return null;
      const token = Symbol(owner);
      current = { owner, token };
      return () => {
        // A stale release (already released) must not free someone else's hold.
        if (current?.token === token) current = null;
      };
    },
    holder() {
      return current?.owner ?? null;
    },
  };
}
