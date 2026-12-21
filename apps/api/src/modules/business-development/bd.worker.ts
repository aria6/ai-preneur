import { isUniqueViolation, type BdCaseRow, type Database } from '@ai-preneur/database';

import type { AiSlot } from '../../core/ai/ai-slot.js';
import { AiError } from '../../core/ai/llm-runner.js';
import type { Logger } from '../../core/logger.js';
import type { BankIdeaLookup } from '../bank-idea/index.js';
import type { BdAi } from './ai/bd-ai.js';
import type { BdCaseInput, BdDraft } from './ai/bd-prompts.js';
import { computeCase } from './bd.calc.js';
import { contentsOf, criteriaOfRow, draftOf } from './bd.mappers.js';
import { createBdRepository } from './bd.repository.js';

const HEARTBEAT_MS = 30_000;
/** A running case without heartbeat this long belongs to a server that stopped. */
const STALE_AFTER_MS = 3 * 60_000;
/** Claims before an interrupted job is given up. */
const MAX_ATTEMPTS = 2;

export interface BdWorker {
  start(): void;
  /** Checks the queue now (after a case is queued) instead of waiting for the interval. */
  wake(): void;
  /** Stops the running job if it is this case's. True when it was running here. */
  cancel(caseId: string): boolean;
  /** Stops polling; the running job is put back in the queue. */
  stop(): Promise<void>;
}

/**
 * Runs queued Cek Proyeksi jobs one at a time inside the API process, polling PostgreSQL,
 * on the platform's shared AI slot (paused / draft time limit: Pengaturan, bd_settings). A draft job writes the four sections (web research)
 * and then the conclusion from the computed numbers; a conclusion job only rewrites the
 * conclusion. Either ends in "review" for the owner.
 */
export function createBdWorker(deps: {
  db: Database;
  logger: Logger;
  ai: BdAi;
  ideas: Pick<BankIdeaLookup, 'brief'>;
  slot: AiSlot;
  intervalMs: number;
}): BdWorker {
  const { db, logger, ai, ideas, slot, intervalMs } = deps;
  const repo = createBdRepository(db);

  let timer: NodeJS.Timeout | undefined;
  let inFlight: Promise<void> | null = null;
  let stopped = true;
  let wakeRequested = false;
  let current: {
    caseId: string;
    controller: AbortController;
    reason: 'cancel' | 'shutdown' | null;
  } | null = null;

  async function execute(row: BdCaseRow): Promise<void> {
    const controller = new AbortController();
    current = { caseId: row.id, controller, reason: null };
    const heartbeat = setInterval(() => {
      void repo
        .heartbeat(row.id)
        .catch((error: unknown) => logger.warn('BD heartbeat failed', { caseId: row.id, error }));
    }, HEARTBEAT_MS);
    const started = Date.now();
    logger.info('BD job started', { caseId: row.id, phase: row.phase });

    try {
      const base: BdCaseInput = {
        title: row.title,
        description: row.description,
        notes: row.notes,
        ideaBrief: row.bankIdeaId ? await ideas.brief(row.bankIdeaId) : null,
      };
      const meta: Record<string, unknown> = {};
      let draft: BdDraft | null = draftOf(row);
      const settings = await repo.settings();

      if (row.phase === 'draft' || !draft) {
        const result = await ai.draft(
          {
            ...base,
            revision:
              draft && row.revisionNote ? { previous: draft, note: row.revisionNote } : null,
          },
          { timeoutMs: settings.draftTimeoutMinutes * 60_000, signal: controller.signal },
        );
        draft = result.draft;
        meta.draft = result.meta;
        // Saved before the conclusion: a failed conclusion is retried without redoing it.
        await repo.updateCase(row.id, { ...draft, phase: 'conclusion', revisionNote: null });
      }

      const criteria = criteriaOfRow(row, settings);
      const calcs = {
        minimal: computeCase({ ...draft, capitalVersion: 'minimal' }, criteria),
        ideal: computeCase({ ...draft, capitalVersion: 'ideal' }, criteria),
      };
      const rewrite = row.phase === 'conclusion';
      const { conclusion, meta: conclusionMeta } = await ai.conclusion(
        {
          ...base,
          draft,
          calcs,
          previous: rewrite ? contentsOf(row).conclusion : null,
          note: rewrite ? row.revisionNote : null,
        },
        controller.signal,
      );
      meta.conclusion = conclusionMeta;
      const durationMs = Date.now() - started;
      await repo.updateCase(row.id, {
        conclusion,
        conclusionStale: false,
        status: 'review',
        phase: 'draft',
        revisionNote: null,
        approvedAt: null,
        finishedAt: new Date(),
        durationMs,
        meta,
      });
      logger.info('BD job succeeded', { caseId: row.id, durationMs });
    } catch (error) {
      const durationMs = Date.now() - started;
      if (error instanceof AiError && error.aborted) {
        if (current?.reason === 'cancel') {
          logger.info('BD job cancelled', { caseId: row.id });
        } else {
          await repo.updateCase(row.id, { status: 'queued' });
          logger.info('BD job interrupted, re-queued', { caseId: row.id });
        }
        return;
      }
      const message =
        error instanceof AiError ? error.message : 'Terjadi kesalahan tak terduga saat menyusun.';
      if (!(error instanceof AiError)) logger.error('BD job crashed', { caseId: row.id, error });
      else logger.warn('BD job failed', { caseId: row.id, message });
      await repo.updateCase(row.id, {
        status: 'failed',
        errorMessage: message.slice(0, 1000),
        finishedAt: new Date(),
        durationMs,
      });
    } finally {
      clearInterval(heartbeat);
      current = null;
    }
  }

  async function tick(): Promise<void> {
    await repo.recoverStale(new Date(Date.now() - STALE_AFTER_MS), MAX_ATTEMPTS);
    for (;;) {
      if (stopped) return;
      // Paused in Pengaturan: queued cases wait.
      if ((await repo.settings()).paused) return;
      // Another module's AI job is running: try again on the next poll.
      const release = slot.tryAcquire('business-development');
      if (!release) return;
      try {
        let row: BdCaseRow | null;
        try {
          row = await repo.claimNext();
        } catch (error) {
          if (isUniqueViolation(error)) return;
          throw error;
        }
        if (!row) return;
        slot.describe(release, `Cek Proyeksi: ${row.title}`);
        await execute(row);
      } finally {
        release();
      }
    }
  }

  function runTick(): void {
    wakeRequested = false;
    inFlight = tick()
      .catch((error: unknown) => logger.error('BD worker tick failed', { error }))
      .finally(() => {
        inFlight = null;
        if (wakeRequested && !stopped) runTick();
        else scheduleNext();
      });
  }

  function scheduleNext(): void {
    if (stopped) return;
    timer = setTimeout(runTick, intervalMs);
  }

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      logger.info('BD worker started', { intervalMs });
      runTick();
    },
    wake() {
      if (stopped) return;
      if (inFlight) {
        wakeRequested = true;
        return;
      }
      if (timer) clearTimeout(timer);
      runTick();
    },
    cancel(caseId) {
      if (current?.caseId !== caseId) return false;
      current.reason = 'cancel';
      current.controller.abort();
      return true;
    },
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (current) {
        current.reason = 'shutdown';
        current.controller.abort();
      }
      if (inFlight) await inFlight;
    },
  };
}
