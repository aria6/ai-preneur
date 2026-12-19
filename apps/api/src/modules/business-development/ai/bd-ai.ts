import type { BdConclusionContent } from '@ai-preneur/shared';

import { OutputError } from '../../../core/ai/json-output.js';
import { AiError, type LlmRunner, type LlmRunOptions } from '../../../core/ai/llm-runner.js';
import type { Logger } from '../../../core/logger.js';
import {
  BD_CONCLUSION_SHAPE,
  BD_DRAFT_SHAPE,
  bdConclusionPrompt,
  bdDraftPrompt,
  parseBdConclusion,
  parseBdDraft,
  repairPrompt,
  type BdConclusionInput,
  type BdDraft,
  type BdDraftInput,
} from './bd-prompts.js';

const CONCLUSION_TIMEOUT_MS = 5 * 60_000;
const REPAIR_TIMEOUT_MS = 3 * 60_000;
const REPAIR_INPUT_MAX = 60_000;
const DRAFT_MAX_TURNS = 40;

type Meta = Record<string, unknown>;

export interface BdAi {
  /** Business model, capital, pricing, projection in one web-research run (minutes). */
  draft(input: BdDraftInput, signal: AbortSignal): Promise<{ draft: BdDraft; meta: Meta }>;
  /** Verdict, risks, validation steps from the computed numbers. No tools; quick. */
  conclusion(
    input: BdConclusionInput,
    signal: AbortSignal,
  ): Promise<{ conclusion: BdConclusionContent; meta: Meta }>;
}

function todayInJakarta(): string {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  );
}

export function createBdAi(deps: {
  runner: LlmRunner;
  logger: Logger;
  draftTimeoutMs: number;
}): BdAi {
  const { runner, logger, draftTimeoutMs } = deps;

  /** Runs the prompt; an unreadable answer gets one cheap repair pass (no tools). */
  async function runParsed<T>(
    prompt: string,
    shape: string,
    options: LlmRunOptions,
    parse: (text: string) => T,
  ): Promise<{ value: T; meta: Meta }> {
    const started = Date.now();
    const first = await runner.run(prompt, options);
    try {
      return { value: parse(first.text), meta: { ...first.meta, repaired: false } };
    } catch (error) {
      if (!(error instanceof OutputError)) throw error;
      logger.warn('BD AI output invalid, asking for a repair', { problem: error.message });
      const remaining = Math.max(60_000, options.timeoutMs - (Date.now() - started));
      const fixed = await runner.run(
        repairPrompt(first.text.slice(0, REPAIR_INPUT_MAX), error.message, shape),
        {
          tools: 'none',
          timeoutMs: Math.min(REPAIR_TIMEOUT_MS, remaining),
          maxTurns: 3,
          ...(options.signal ? { signal: options.signal } : {}),
        },
      );
      try {
        return { value: parse(fixed.text), meta: { ...first.meta, repaired: true } };
      } catch (again) {
        if (again instanceof OutputError)
          throw new AiError(`Jawaban AI tidak bisa dibaca (${again.message}). Coba lagi.`);
        throw again;
      }
    }
  }

  return {
    async draft(input, signal) {
      const { value, meta } = await runParsed(
        bdDraftPrompt(input, todayInJakarta()),
        BD_DRAFT_SHAPE,
        { tools: 'web', timeoutMs: draftTimeoutMs, maxTurns: DRAFT_MAX_TURNS, signal },
        parseBdDraft,
      );
      return { draft: value, meta };
    },

    async conclusion(input, signal) {
      const { value, meta } = await runParsed(
        bdConclusionPrompt(input),
        BD_CONCLUSION_SHAPE,
        { tools: 'none', timeoutMs: CONCLUSION_TIMEOUT_MS, maxTurns: 3, signal },
        parseBdConclusion,
      );
      return { conclusion: value, meta };
    },
  };
}
