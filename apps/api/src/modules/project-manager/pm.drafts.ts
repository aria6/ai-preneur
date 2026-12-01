import { randomUUID } from 'node:crypto';

import type { PmDraftDto, PmDraftResult, PmIdeaSnapshot } from '@ai-preneur/shared';

import type { AiSlot } from '../../core/ai/ai-slot.js';
import { AiError } from '../../core/ai/llm-runner.js';
import { notFound } from '../../core/errors.js';
import type { Logger } from '../../core/logger.js';
import type { PmAi } from './ai/pm-ai.js';

/** How often a queued draft checks whether the AI slot is free. */
const POLL_MS = 1_000;
/** Drafts are kept this long after they end (the form polls for the result). */
const KEEP_MS = 30 * 60_000;
/** A queued draft nobody polls any more is dropped (tab closed). */
const ABANDONED_MS = 60_000;

interface Draft {
  id: string;
  userId: string;
  status: PmDraftDto['status'];
  result: PmDraftResult | null;
  error: string | null;
  controller: AbortController;
  createdAt: number;
  endedAt: number | null;
  lastSeenAt: number;
}

/**
 * "Perintah → judul, goal, objektif, durasi" drafts. Short-lived and interactive, so
 * they live in memory (a restart only means clicking Generate again). A draft waits for
 * the shared AI slot with priority: background workers do not take the slot while a
 * draft waits, so it runs as soon as the current job ends.
 */
export function createPmDrafts(deps: { ai: PmAi; slot: AiSlot; logger: Logger }) {
  const { ai, slot, logger } = deps;
  const drafts = new Map<string, Draft>();

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  function sweep(now: number): void {
    for (const [id, draft] of drafts) {
      if (draft.endedAt !== null && now - draft.endedAt > KEEP_MS) drafts.delete(id);
    }
  }

  async function run(draft: Draft, command: string, idea: PmIdeaSnapshot | null): Promise<void> {
    const unregister = slot.requestPriority();
    let release: (() => void) | null = null;
    try {
      while (!release) {
        if (draft.controller.signal.aborted) return;
        if (Date.now() - draft.lastSeenAt > ABANDONED_MS) {
          draft.controller.abort();
          draft.status = 'cancelled';
          return;
        }
        release = slot.tryAcquire('pm-hq-draft', { priority: true });
        if (!release) await sleep(POLL_MS);
      }
      unregister();
      slot.describe(release, 'PM HQ · Menyusun goal & objektif');
      draft.status = 'running';
      draft.result = await ai.draft(command, idea, draft.controller.signal);
      draft.status = 'done';
    } catch (error) {
      if (draft.controller.signal.aborted) {
        draft.status = 'cancelled';
      } else {
        draft.status = 'failed';
        draft.error =
          error instanceof AiError
            ? error.message
            : 'Terjadi kesalahan tak terduga saat proses AI.';
        if (!(error instanceof AiError)) logger.error('PM HQ draft crashed', { error });
      }
    } finally {
      unregister();
      release?.();
      draft.endedAt = Date.now();
    }
  }

  function toDto(draft: Draft): PmDraftDto {
    const holder = draft.status === 'queued' ? slot.status() : null;
    return {
      id: draft.id,
      status: draft.status,
      waitingFor: holder ? { label: holder.label, since: holder.since.toISOString() } : null,
      result: draft.result,
      error: draft.error,
    };
  }

  function find(id: string, userId: string): Draft {
    const draft = drafts.get(id);
    if (!draft || draft.userId !== userId)
      throw notFound('Draf tidak ditemukan. Coba generate lagi.');
    return draft;
  }

  return {
    start(userId: string, command: string, idea: PmIdeaSnapshot | null): PmDraftDto {
      const now = Date.now();
      sweep(now);
      const draft: Draft = {
        id: randomUUID(),
        userId,
        status: 'queued',
        result: null,
        error: null,
        controller: new AbortController(),
        createdAt: now,
        endedAt: null,
        lastSeenAt: now,
      };
      drafts.set(draft.id, draft);
      void run(draft, command, idea);
      return toDto(draft);
    },

    get(id: string, userId: string): PmDraftDto {
      const draft = find(id, userId);
      draft.lastSeenAt = Date.now();
      return toDto(draft);
    },

    cancel(id: string, userId: string): void {
      const draft = find(id, userId);
      if (draft.status === 'queued' || draft.status === 'running') {
        draft.controller.abort();
        draft.status = 'cancelled';
      }
    },

    /** Server shutdown: stop waiting/running drafts. */
    stopAll(): void {
      for (const draft of drafts.values()) draft.controller.abort();
    },
  };
}

export type PmDrafts = ReturnType<typeof createPmDrafts>;
