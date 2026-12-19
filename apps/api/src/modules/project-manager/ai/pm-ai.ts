import type {
  PmCharterContent,
  PmDelegationContent,
  PmDraftResult,
  PmIdeaSnapshot,
  PmReportContent,
  PmSource,
  SmStrategyContent,
  SmVideoRecipe,
} from '@ai-preneur/shared';

import { AiError, type LlmRunner, type LlmRunOptions } from '../../../core/ai/llm-runner.js';
import type { Logger } from '../../../core/logger.js';
import {
  OutputError,
  parseCharter,
  parseDelegation,
  parseDraft,
  parseReport,
  parseSync,
  parseTaskResult,
} from './output.js';
import {
  charterPrompt,
  delegationPrompt,
  draftPrompt,
  repairPrompt,
  reportPrompt,
  syncPrompt,
  taskPrompt,
  type ProjectContext,
  type ReportPromptInput,
  type Revision,
  type SyncItem,
  type TaskPromptInput,
} from './prompts.js';
import {
  campaignDays,
  parseSmStrategy,
  SM_STRATEGY_SHAPE,
  smStrategyPrompt,
  type SmStrategyInput,
} from './sm-strategy.js';
import {
  parseSmCreator,
  parseSmEvaluation,
  SM_CREATOR_SHAPE,
  SM_EVALUATION_SHAPE,
  smCreatorPrompt,
  smEvaluationPrompt,
  type SmCreatorInput,
  type SmEvaluationInput,
} from './sm-creator.js';
import {
  parseSmReviewer,
  smReviewerPrompt,
  type SmReviewScreen,
  type SmReviewVerdict,
} from './sm-reviewer.js';
import {
  parseSmDirector,
  smDirectorPrompt,
  type SmDirectedDraft,
  type SmDirectorInput,
} from './sm-director.js';
import {
  BD_SHAPES,
  BD_STAGE_USES_WEB,
  bdStagePrompt,
  parseBdStage,
  type BdStageContent,
  type BdStageInput,
} from './bd-prompts.js';
import {
  parseSmDesigner,
  SM_DESIGNER_SHAPE,
  smDesignerPrompt,
  type SmDesignedTheme,
  type SmDesignerInput,
  type SmDesignerPick,
} from './sm-designer.js';

const REPAIR_TIMEOUT_MS = 3 * 60_000;
const REPAIR_INPUT_MAX = 40_000;
const PLAN_TIMEOUT_MS = 6 * 60_000;
const REPORT_TIMEOUT_MS = 8 * 60_000;

type Meta = Record<string, unknown>;

export interface PmAi {
  /** Command → title, goal, objective, duration. Quick, no tools. */
  draft(command: string, idea: PmIdeaSnapshot | null, signal: AbortSignal): Promise<PmDraftResult>;
  charter(
    project: ProjectContext,
    revision: Revision<PmCharterContent> | null,
    signal: AbortSignal,
  ): Promise<{ content: PmCharterContent; meta: Meta }>;
  delegation(
    project: ProjectContext,
    charter: PmCharterContent,
    revision: Revision<PmDelegationContent> | null,
    signal: AbortSignal,
  ): Promise<{ content: PmDelegationContent; meta: Meta }>;
  task(
    input: TaskPromptInput,
    signal: AbortSignal,
  ): Promise<{ result: { summary: string; content: string; sources: PmSource[] }; meta: Meta }>;
  report(
    input: ReportPromptInput,
    signal: AbortSignal,
  ): Promise<{ content: PmReportContent; meta: Meta }>;
  /** Rewrites the AI instructions of items the owner edited. key → instruction. */
  sync(
    project: ProjectContext,
    charter: PmCharterContent | null,
    items: SyncItem[],
    signal: AbortSignal,
  ): Promise<{ instructions: Map<string, string>; meta: Meta }>;
  /** Social Media Manager: research + strategy & content calendar (web search). */
  smStrategy(
    input: SmStrategyInput,
    signal: AbortSignal,
  ): Promise<{ content: SmStrategyContent; meta: Meta }>;
  /** Creator: one video recipe per content (no tools). */
  smCreator(
    input: SmCreatorInput,
    signal: AbortSignal,
  ): Promise<{ recipes: Map<string, SmVideoRecipe>; meta: Meta }>;
  /** Desainer Tema: 3 video themes (color palettes) for a campaign (no tools). */
  smThemes(
    input: SmDesignerInput,
    signal: AbortSignal,
  ): Promise<{ themes: SmDesignedTheme[]; pick: SmDesignerPick | null; meta: Meta }>;
  /**
   * Sutradara Adegan: animation code for the asked screens (no tools). screen index →
   * scene draft. Screens it skipped are missing from the map.
   */
  smDirector(
    input: SmDirectorInput,
    signal: AbortSignal,
  ): Promise<{ scenes: Map<number, SmDirectedDraft>; meta: Meta }>;
  /**
   * Penilai Adegan: looks at stills (Read tool, only `dir`) and judges each screen.
   * Screens it skipped are missing from the map.
   */
  smReviewer(
    input: { title: string; screens: SmReviewScreen[]; dir: string },
    signal: AbortSignal,
  ): Promise<{ verdicts: Map<number, SmReviewVerdict>; meta: Meta }>;
  smEvaluation(
    input: SmEvaluationInput,
    signal: AbortSignal,
  ): Promise<{ content: ReturnType<typeof parseSmEvaluation>; meta: Meta }>;
  /** BD Manager AIgent: one Business Case stage (web search except the conclusion). */
  bdStage(
    input: BdStageInput,
    signal: AbortSignal,
  ): Promise<{ content: BdStageContent; meta: Meta }>;
}

function todayInJakarta(): string {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());
}

const DRAFT_TIMEOUT_MS = 3 * 60_000;

const SHAPES = {
  sync: '{ "items": [{ "key": "T1", "instruction": "" }] }',
  draft: '{ "title": "", "goal": "", "objective": "", "durationDays": null, "notes": [""] }',
  charter:
    '{ "hypothesis": "", "scope": "", "outputForm": "", "durationDays": 28, "successCriteria": [{ "metric": "", "target": "", "howMeasured": "" }], "assumptions": [""] }',
  delegation:
    '{ "departments": [{ "key": "", "reason": "" }], "tasks": [{ "ref": "T1", "title": "", "summary": "", "why": "", "outcome": "", "ownerSteps": [], "description": "", "assignee": "hq", "department": null, "dependsOn": [], "dueDay": null }], "mandates": [{ "department": "", "summary": "", "scope": "", "deliverables": [""], "successCriteria": [""], "deadlineDay": null }] }',
  task: '{ "summary": "", "content": "Markdown", "sources": [{ "title": "", "url": "" }] }',
  report:
    '{ "verdict": null, "answer": "", "criteria": [{ "metric": "", "target": "", "actual": "", "status": "unclear" }], "content": "Markdown", "nextSteps": [""] }',
  sm_strategy: SM_STRATEGY_SHAPE,
  sm_creator: SM_CREATOR_SHAPE,
  sm_designer: SM_DESIGNER_SHAPE,
  sm_evaluation: SM_EVALUATION_SHAPE,
  bd_model: BD_SHAPES.model,
  bd_capital: BD_SHAPES.capital,
  bd_pricing: BD_SHAPES.pricing,
  bd_projection: BD_SHAPES.projection,
  bd_conclusion: BD_SHAPES.conclusion,
} as const;

export function createPmAi(deps: {
  runner: LlmRunner;
  logger: Logger;
  /** Upper bound for web-research jobs (charter, HQ tasks). */
  taskTimeoutMs: number;
}): PmAi {
  const { runner, logger, taskTimeoutMs } = deps;

  /** Runs a prompt and parses it; one cheap repair pass (no tools) if the JSON is unusable. */
  async function runParsed<T>(
    kind: keyof typeof SHAPES,
    prompt: string,
    options: LlmRunOptions,
    parse: (text: string) => T,
  ): Promise<{ value: T; meta: Meta }> {
    const started = Date.now();
    const first = await runner.run(prompt, options);
    try {
      return { value: parse(first.text), meta: { ...first.meta, repaired: false } };
    } catch (error) {
      if (!(error instanceof OutputError)) throw error;
      logger.warn('PM HQ AI output invalid, asking for a repair', { kind, problem: error.message });
      const remaining = Math.max(60_000, options.timeoutMs - (Date.now() - started));
      const fixed = await runner.run(
        repairPrompt(first.text.slice(0, REPAIR_INPUT_MAX), error.message, SHAPES[kind]),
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
    async draft(command, idea, signal) {
      const { value } = await runParsed(
        'draft',
        draftPrompt(command, idea, todayInJakarta()),
        { tools: 'none', timeoutMs: DRAFT_TIMEOUT_MS, maxTurns: 3, signal },
        parseDraft,
      );
      return value;
    },

    async charter(project, revision, signal) {
      const { value, meta } = await runParsed(
        'charter',
        charterPrompt(project, revision, todayInJakarta()),
        { tools: 'web', timeoutMs: Math.min(taskTimeoutMs, 10 * 60_000), maxTurns: 15, signal },
        parseCharter,
      );
      return { content: value, meta };
    },

    async delegation(project, charter, revision, signal) {
      const { value, meta } = await runParsed(
        'delegation',
        delegationPrompt(project, charter, revision, todayInJakarta()),
        { tools: 'none', timeoutMs: PLAN_TIMEOUT_MS, maxTurns: 3, signal },
        parseDelegation,
      );
      return { content: value, meta };
    },

    async task(input, signal) {
      const { value, meta } = await runParsed(
        'task',
        taskPrompt(input, todayInJakarta()),
        { tools: 'web', timeoutMs: taskTimeoutMs, maxTurns: 40, signal },
        parseTaskResult,
      );
      return { result: value, meta };
    },

    async sync(project, charter, items, signal) {
      const keys = items.map((item) => item.key);
      const { value, meta } = await runParsed(
        'sync',
        syncPrompt(project, charter, items, todayInJakarta()),
        { tools: 'none', timeoutMs: PLAN_TIMEOUT_MS, maxTurns: 3, signal },
        (text) => parseSync(text, keys),
      );
      return { instructions: value, meta };
    },

    async smStrategy(input, signal) {
      const { value, meta } = await runParsed(
        'sm_strategy',
        smStrategyPrompt(input, todayInJakarta()),
        { tools: 'web', timeoutMs: taskTimeoutMs, maxTurns: 30, signal },
        (text) => parseSmStrategy(text, campaignDays(input) ?? undefined),
      );
      return { content: value, meta };
    },

    async smCreator(input, signal) {
      const expected = input.items.map((item) => ({
        ref: item.ref,
        template: item.template,
        visualStyle: item.visualStyle,
      }));
      const { value, meta } = await runParsed(
        'sm_creator',
        smCreatorPrompt(input, todayInJakarta()),
        {
          tools: 'none',
          timeoutMs: Math.min(taskTimeoutMs, 10 * 60_000),
          maxTurns: 3,
          signal,
        },
        (text) => parseSmCreator(text, expected),
      );
      return { recipes: value, meta };
    },

    async smThemes(input, signal) {
      const { value, meta } = await runParsed(
        'sm_designer',
        smDesignerPrompt(input),
        { tools: 'none', timeoutMs: Math.min(taskTimeoutMs, 8 * 60_000), maxTurns: 3, signal },
        (text) => parseSmDesigner(text, input.existing),
      );
      return { ...value, meta };
    },

    async smDirector(input, signal) {
      const result = await runner.run(smDirectorPrompt(input), {
        tools: 'none',
        timeoutMs: Math.max(taskTimeoutMs, 20 * 60_000),
        maxTurns: 3,
        signal,
      });
      try {
        const wanted = input.screens.map((screen) => screen.index);
        return { scenes: parseSmDirector(result.text, wanted), meta: result.meta };
      } catch (error) {
        if (error instanceof OutputError)
          throw new AiError(`Jawaban Sutradara Adegan tidak bisa dibaca (${error.message}).`);
        throw error;
      }
    },

    async smReviewer(input, signal) {
      const result = await runner.run(smReviewerPrompt(input.title, input.screens), {
        tools: 'read',
        readDir: input.dir,
        timeoutMs: 10 * 60_000,
        maxTurns: input.screens.length * 3 + 6,
        signal,
      });
      try {
        const wanted = input.screens.map((screen) => screen.index);
        return { verdicts: parseSmReviewer(result.text, wanted), meta: result.meta };
      } catch (error) {
        if (error instanceof OutputError)
          throw new AiError(`Jawaban Penilai Adegan tidak bisa dibaca (${error.message}).`);
        throw error;
      }
    },

    async smEvaluation(input, signal) {
      const { value, meta } = await runParsed(
        'sm_evaluation',
        smEvaluationPrompt(input, todayInJakarta()),
        { tools: 'none', timeoutMs: REPORT_TIMEOUT_MS, maxTurns: 3, signal },
        parseSmEvaluation,
      );
      return { content: value, meta };
    },

    async bdStage(input, signal) {
      const web = BD_STAGE_USES_WEB[input.stage];
      const { value, meta } = await runParsed(
        `bd_${input.stage}`,
        bdStagePrompt(input, todayInJakarta()),
        web
          ? { tools: 'web', timeoutMs: taskTimeoutMs, maxTurns: 30, signal }
          : { tools: 'none', timeoutMs: REPORT_TIMEOUT_MS, maxTurns: 3, signal },
        (text) => parseBdStage(input.stage, text),
      );
      return { content: value, meta: { ...meta, stage: input.stage } };
    },

    async report(input, signal) {
      const { value, meta } = await runParsed(
        'report',
        reportPrompt(input, todayInJakarta()),
        { tools: 'none', timeoutMs: REPORT_TIMEOUT_MS, maxTurns: 3, signal },
        parseReport,
      );
      return { content: value, meta };
    },
  };
}
