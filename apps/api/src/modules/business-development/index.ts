import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Database } from '@ai-preneur/database';
import type { Router } from 'express';

import type { AiSlot } from '../../core/ai/ai-slot.js';
import { createClaudeCliRunner } from '../../core/ai/claude-cli.runner.js';
import type { Logger } from '../../core/logger.js';
import { createBankIdeaLookup } from '../bank-idea/index.js';
import { createBdAi } from './ai/bd-ai.js';
import { createBdRouter } from './bd.routes.js';
import { createBdService } from './bd.service.js';
import { createBdWorker, type BdWorker } from './bd.worker.js';

/**
 * Business Development AIgency — BD Manager AIgent "Cek Proyeksi": is this business worth
 * running? Draft (business model, capital, pricing, projection) + conclusion by AI, all
 * totals computed by the API, one owner review. See docs/bd-manager.md.
 */

export interface BdModuleConfig {
  workerIntervalMs: number;
  draftTimeoutMs: number;
  claudeBin: string;
  claudeModel: string | null;
}

interface BdDeps {
  db: Database;
  logger: Logger;
}

export function createBdModuleRouter(
  deps: BdDeps & {
    /** The running worker, or null when BD_WORKER_ENABLED=false. */
    worker: Pick<BdWorker, 'wake' | 'cancel'> | null;
  },
): Router {
  return createBdRouter({
    service: createBdService({
      db: deps.db,
      logger: deps.logger,
      ideas: createBankIdeaLookup(deps.db),
      worker: deps.worker,
    }),
  });
}

/** Background Cek Proyeksi runner. Started by server.ts when BD_WORKER_ENABLED=true. */
export function createBdModuleWorker(
  deps: BdDeps & { config: BdModuleConfig; slot: AiSlot },
): BdWorker {
  const runner = createClaudeCliRunner({
    bin: deps.config.claudeBin,
    model: deps.config.claudeModel,
    // Empty folder: the CLI has nothing of the app to read or change.
    workDir: join(tmpdir(), 'ai-preneur-bd'),
    logger: deps.logger,
  });
  return createBdWorker({
    db: deps.db,
    logger: deps.logger,
    ai: createBdAi({ runner, logger: deps.logger, draftTimeoutMs: deps.config.draftTimeoutMs }),
    ideas: createBankIdeaLookup(deps.db),
    slot: deps.slot,
    intervalMs: deps.config.workerIntervalMs,
  });
}

export type { BdWorker } from './bd.worker.js';
