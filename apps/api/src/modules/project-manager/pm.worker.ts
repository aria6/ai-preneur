import {
  isUniqueViolation,
  type Database,
  type PmAiJobRow,
  type PmProjectRow,
} from '@ai-preneur/database';
import {
  PM_ASSIGNEE_LABELS,
  PM_DEPARTMENT_INFO,
  PM_JOB_KIND_LABELS,
  PM_TASK_STATUS_LABELS,
  type PmCharterContent,
  type PmDelegationContent,
  type PmReportContent,
  type PmTaskResult,
} from '@ai-preneur/shared';

import type { AiSlot } from '../../core/ai/ai-slot.js';
import { AiError } from '../../core/ai/llm-runner.js';
import type { Logger } from '../../core/logger.js';
import type { PmAi } from './ai/pm-ai.js';
import type { ProjectContext, Revision, SyncItem } from './ai/prompts.js';
import { ideaSnapshotOf, taskResultsOf } from './pm.mappers.js';
import { createPmRepository, type PmDocumentKind } from './pm.repository.js';
import { advanceProject } from './pm.workflow.js';
import type { BankIdeaLookup } from '../bank-idea/index.js';
import { BdJobDiscarded, type BdJobs } from './bd/bd.jobs.js';
import { SmJobDiscarded, type SmJobs } from './social/sm.jobs.js';

const HEARTBEAT_MS = 30_000;
/** A running row without heartbeat this long belongs to a server that stopped. */
const STALE_AFTER_MS = 3 * 60_000;
/** Claims before an interrupted job is given up. */
const MAX_ATTEMPTS = 2;
/** Context limits so prompts stay a sensible size. */
const DEPENDENCY_CONTENT_MAX = 6_000;
const REPORT_TASK_CONTENT_MAX = 5_000;
const REPORT_CONTENT_TOTAL_MAX = 60_000;

export interface PmWorker {
  start(): void;
  /** Checks the queue now (after a job is queued) instead of waiting for the interval. */
  wake(): void;
  /** Stops the running job if it is this one. True when it was running here. */
  cancel(jobId: string): boolean;
  /** Stops polling; the running job is put back in the queue. */
  stop(): Promise<void>;
}

class Discarded extends Error {}

async function projectContext(
  project: PmProjectRow,
  ideas: Pick<BankIdeaLookup, 'brief'>,
): Promise<ProjectContext> {
  return {
    ideaBrief: project.bankIdeaId ? await ideas.brief(project.bankIdeaId) : null,
    command: project.command,
    title: project.title,
    goal: project.goal,
    objective: project.objective,
    durationDays: project.durationDays,
    idea: ideaSnapshotOf(project),
  };
}

const lastResult = (results: PmTaskResult[]): PmTaskResult | undefined => results.at(-1);

/**
 * Runs queued Project Manager HQ AI jobs (charter, delegation plan, HQ tasks, final
 * report) one at a time, inside the API process, by polling PostgreSQL. It shares the
 * platform's single AI slot with the Bank Idea worker (same Claude quota).
 */
export function createPmWorker(deps: {
  db: Database;
  logger: Logger;
  ai: PmAi;
  /** Bank Idea research handed to the AI when the project came from an idea. */
  ideas: Pick<BankIdeaLookup, 'brief'>;
  /** Social Media Manager AIgent jobs (kinds sm_*). */
  social: SmJobs;
  /** BD Manager AIgent jobs (kind bd_stage). */
  bd: BdJobs;
  slot: AiSlot;
  intervalMs: number;
}): PmWorker {
  const { db, logger, ai, ideas, social, bd, slot, intervalMs } = deps;
  const repo = createPmRepository(db);

  let timer: NodeJS.Timeout | undefined;
  let inFlight: Promise<void> | null = null;
  let stopped = true;
  let wakeRequested = false;
  let current: {
    jobId: string;
    controller: AbortController;
    reason: 'cancel' | 'shutdown' | null;
  } | null = null;

  async function revisionOf<T>(job: PmAiJobRow, kind: PmDocumentKind): Promise<Revision<T> | null> {
    if (!job.revisionNote) return null;
    const previous = await repo.latestDocument(job.projectId, kind);
    return previous ? { previous: previous.content as T, note: job.revisionNote } : null;
  }

  async function approvedCharter(projectId: string): Promise<PmCharterContent | null> {
    const doc = await repo.findApprovedDocument(projectId, 'charter');
    return (doc?.content as PmCharterContent | undefined) ?? null;
  }

  /** Stores an AI document as a pending version and opens its review decision. */
  async function saveDocument(
    job: PmAiJobRow,
    values: {
      kind: PmDocumentKind;
      content: unknown;
      meta: Record<string, unknown>;
      durationMs: number;
      drafting: PmProjectRow['status'];
      review: PmProjectRow['status'];
      decision: 'charter_review' | 'delegation_review' | 'report_review';
      title: (version: number) => string;
    },
  ): Promise<void> {
    await db.transaction(async (tx) => {
      const txRepo = createPmRepository(tx);
      const project = await txRepo.findProjectForUpdate(job.projectId);
      const finished = await txRepo.finishJob(job.id, 'succeeded', {
        durationMs: values.durationMs,
        meta: values.meta,
      });
      if (!finished || !project || project.status !== values.drafting) return;
      await txRepo.supersedePending(job.projectId, values.kind);
      const doc = await txRepo.insertDocument({
        projectId: job.projectId,
        kind: values.kind,
        content: values.content,
        revisionNote: job.revisionNote,
        source: 'ai',
        meta: values.meta,
      });
      await txRepo.insertDecision({
        projectId: job.projectId,
        kind: values.decision,
        refId: doc.id,
        title: values.title(doc.version),
      });
      await txRepo.updateProject(job.projectId, { status: values.review });
    });
  }

  async function runCharter(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal) {
    const started = Date.now();
    const { content, meta } = await ai.charter(
      await projectContext(project, ideas),
      await revisionOf<PmCharterContent>(job, 'charter'),
      signal,
    );
    await saveDocument(job, {
      kind: 'charter',
      content,
      meta,
      durationMs: Date.now() - started,
      drafting: 'charter_drafting',
      review: 'charter_review',
      decision: 'charter_review',
      title: (v) => `Charter v${v}`,
    });
  }

  async function runDelegation(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal) {
    const charter = await approvedCharter(project.id);
    if (!charter) throw new AiError('Charter yang disetujui tidak ditemukan.');
    const started = Date.now();
    const { content, meta } = await ai.delegation(
      await projectContext(project, ideas),
      charter,
      await revisionOf<PmDelegationContent>(job, 'delegation'),
      signal,
    );
    await saveDocument(job, {
      kind: 'delegation',
      content,
      meta,
      durationMs: Date.now() - started,
      drafting: 'delegation_drafting',
      review: 'delegation_review',
      decision: 'delegation_review',
      title: (v) => `Rencana delegasi v${v}`,
    });
  }

  async function runTask(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal) {
    const task = job.taskId ? await repo.findTask(job.taskId) : undefined;
    if (!task || task.status !== 'queued') throw new Discarded();
    await repo.updateTask(task.id, { status: 'running', errorMessage: null });

    const tasks = await repo.listTasks(project.id);
    const dependencies = tasks
      .filter((other) => task.dependsOn.includes(other.ref) && other.status === 'done')
      .flatMap((other) => {
        const result = lastResult(taskResultsOf(other));
        const content = result?.content ?? (other.note ? `Catatan owner: ${other.note}` : '');
        return content || result
          ? [
              {
                ref: other.ref,
                title: other.title,
                summary: result?.summary ?? 'Dikerjakan manual oleh owner.',
                content: content.slice(0, DEPENDENCY_CONTENT_MAX),
              },
            ]
          : [];
      });
    const previous = lastResult(taskResultsOf(task));

    const started = Date.now();
    const { result, meta } = await ai.task(
      {
        project: await projectContext(project, ideas),
        charter: await approvedCharter(project.id),
        task: {
          ref: task.ref,
          title: task.title,
          description: task.description,
          summary: task.summary,
          outcome: task.outcome,
        },
        dependencies,
        revision:
          job.revisionNote && previous
            ? {
                previous: { summary: previous.summary, content: previous.content },
                note: job.revisionNote,
              }
            : null,
      },
      signal,
    );
    const durationMs = Date.now() - started;

    await db.transaction(async (tx) => {
      const txRepo = createPmRepository(tx);
      await txRepo.findProjectForUpdate(project.id);
      const finished = await txRepo.finishJob(job.id, 'succeeded', { durationMs, meta });
      const fresh = await txRepo.findTaskForUpdate(task.id);
      if (!finished || !fresh || fresh.status !== 'running') return;
      const results = taskResultsOf(fresh);
      const version = results.length + 1;
      const entry: PmTaskResult = {
        version,
        ...result,
        revisionNote: job.revisionNote,
        createdAt: new Date().toISOString(),
      };
      await txRepo.updateTask(task.id, {
        status: 'review',
        results: [...results, entry],
        errorMessage: null,
      });
      await txRepo.insertDecision({
        projectId: project.id,
        kind: 'task_review',
        refId: task.id,
        title: `${task.ref} · ${task.title} (hasil v${version})`.slice(0, 300),
      });
    });
  }

  async function runReport(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal) {
    const [tasks, mandates] = await Promise.all([
      repo.listTasks(project.id),
      repo.listMandates(project.id),
    ]);
    let budget = REPORT_CONTENT_TOTAL_MAX;
    const taskInputs = tasks.map((task) => {
      const result = task.status === 'done' ? lastResult(taskResultsOf(task)) : undefined;
      const content = (result?.content ?? '').slice(0, Math.min(REPORT_TASK_CONTENT_MAX, budget));
      budget = Math.max(0, budget - content.length);
      return {
        ref: task.ref,
        title: task.title,
        executor:
          task.assignee === 'department' && task.department
            ? PM_DEPARTMENT_INFO[task.department].label
            : PM_ASSIGNEE_LABELS[task.assignee],
        status: PM_TASK_STATUS_LABELS[task.status],
        note: task.note,
        result: result ? { summary: result.summary, content } : null,
      };
    });

    const started = Date.now();
    const { content, meta } = await ai.report(
      {
        project: await projectContext(project, ideas),
        charter: await approvedCharter(project.id),
        tasks: taskInputs,
        mandates: mandates.map((m) => ({
          department: PM_DEPARTMENT_INFO[m.department].label,
          scope: m.scope,
        })),
        revision: await revisionOf<PmReportContent>(job, 'report'),
      },
      signal,
    );
    await saveDocument(job, {
      kind: 'report',
      content,
      meta,
      durationMs: Date.now() - started,
      drafting: 'report_drafting',
      review: 'report_review',
      decision: 'report_review',
      title: (v) => `Laporan akhir v${v}`,
    });
  }

  async function runSync(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal) {
    const [tasks, mandates] = await Promise.all([
      repo.listTasks(project.id),
      repo.listMandates(project.id),
    ]);
    const staleTasks = tasks.filter((t) => t.instructionStale && t.status !== 'cancelled');
    const staleMandates = mandates.filter((m) => m.instructionStale);
    const started = Date.now();
    let instructions = new Map<string, string>();
    let meta: Record<string, unknown> = {};
    if (staleTasks.length > 0 || staleMandates.length > 0) {
      const lines = (...parts: (string | false | null)[]) => parts.filter(Boolean).join('\n');
      const items: SyncItem[] = [
        ...staleTasks.map((task) => ({
          key: task.ref,
          kind: 'task' as const,
          executor:
            task.assignee === 'department' && task.department
              ? PM_DEPARTMENT_INFO[task.department].manager
              : 'HQ (riset/analisis AI)',
          ownerText: lines(
            `Judul: ${task.title}`,
            task.summary && `Apa yang dikerjakan: ${task.summary}`,
            task.why && `Kenapa perlu: ${task.why}`,
            task.outcome && `Hasilnya nanti: ${task.outcome}`,
            task.dueDay !== null && `Target: hari ke-${task.dueDay}`,
          ),
          previousInstruction: task.description,
        })),
        ...staleMandates.map((mandate) => ({
          key: mandate.department,
          kind: 'mandate' as const,
          executor: PM_DEPARTMENT_INFO[mandate.department].manager,
          ownerText: lines(
            mandate.summary && `Ringkasan: ${mandate.summary}`,
            mandate.deliverables.length > 0 && `Deliverable: ${mandate.deliverables.join('; ')}`,
            mandate.successCriteria.length > 0 &&
              `Ukuran sukses: ${mandate.successCriteria.join('; ')}`,
            mandate.deadlineDay !== null && `Deadline: hari ke-${mandate.deadlineDay}`,
          ),
          previousInstruction: mandate.scope,
        })),
      ];
      ({ instructions, meta } = await ai.sync(
        await projectContext(project, ideas),
        await approvedCharter(project.id),
        items,
        signal,
      ));
    }
    const durationMs = Date.now() - started;
    await db.transaction(async (tx) => {
      const txRepo = createPmRepository(tx);
      await txRepo.findProjectForUpdate(project.id);
      if (!(await txRepo.finishJob(job.id, 'succeeded', { durationMs, meta }))) return;
      for (const task of staleTasks) {
        const instruction = instructions.get(task.ref);
        if (instruction)
          await txRepo.updateTask(task.id, { description: instruction, instructionStale: false });
      }
      for (const mandate of staleMandates) {
        const instruction = instructions.get(mandate.department);
        if (instruction)
          await txRepo.updateMandate(mandate.id, { scope: instruction, instructionStale: false });
      }
      await advanceProject(tx, project.id, null);
    });
  }

  async function failTask(job: PmAiJobRow, message: string): Promise<void> {
    if (!job.taskId) return;
    const task = await repo.findTask(job.taskId);
    if (task && (task.status === 'running' || task.status === 'queued')) {
      await repo.updateTask(task.id, { status: 'failed', errorMessage: message.slice(0, 1000) });
    }
  }

  async function execute(job: PmAiJobRow): Promise<void> {
    const project = await repo.findProject(job.projectId);
    if (!project || project.status === 'cancelled') {
      await repo.finishJob(job.id, 'cancelled', { durationMs: null });
      return;
    }

    const controller = new AbortController();
    current = { jobId: job.id, controller, reason: null };
    const heartbeat = setInterval(() => {
      void repo
        .heartbeat(job.id)
        .catch((error: unknown) => logger.warn('PM HQ heartbeat failed', { jobId: job.id, error }));
    }, HEARTBEAT_MS);
    const started = Date.now();
    logger.info('PM HQ job started', { jobId: job.id, projectId: project.id, kind: job.kind });

    try {
      if (job.kind === 'charter') await runCharter(job, project, controller.signal);
      else if (job.kind === 'delegation') await runDelegation(job, project, controller.signal);
      else if (job.kind === 'task') await runTask(job, project, controller.signal);
      else if (job.kind === 'sync') await runSync(job, project, controller.signal);
      else if (job.kind === 'sm_strategy')
        await social.strategy(
          job,
          project,
          await projectContext(project, ideas),
          controller.signal,
        );
      else if (job.kind === 'sm_produce') await social.produce(job, project, controller.signal);
      else if (job.kind === 'sm_evaluation') await social.evaluate(job, project, controller.signal);
      else if (job.kind === 'sm_theme') await social.theme(job, project, controller.signal);
      else if (job.kind === 'bd_stage')
        await bd.stage(job, project, await projectContext(project, ideas), controller.signal);
      else await runReport(job, project, controller.signal);
      logger.info('PM HQ job succeeded', {
        jobId: job.id,
        kind: job.kind,
        durationMs: Date.now() - started,
      });
    } catch (error) {
      const durationMs = Date.now() - started;
      if (
        error instanceof Discarded ||
        error instanceof SmJobDiscarded ||
        error instanceof BdJobDiscarded
      ) {
        await repo.finishJob(job.id, 'cancelled', { durationMs: null });
        return;
      }
      if (error instanceof AiError && error.aborted) {
        if (current?.reason === 'cancel') {
          await repo.finishJob(job.id, 'cancelled', { durationMs });
          logger.info('PM HQ job cancelled', { jobId: job.id });
        } else {
          await repo.requeue(job.id);
          if (job.taskId) await repo.updateTask(job.taskId, { status: 'queued' });
          logger.info('PM HQ job interrupted, re-queued', { jobId: job.id });
        }
        return;
      }
      const message =
        error instanceof AiError ? error.message : 'Terjadi kesalahan tak terduga saat proses AI.';
      if (error instanceof AiError) logger.warn('PM HQ job failed', { jobId: job.id, message });
      else logger.error('PM HQ job crashed', { jobId: job.id, error });
      await repo.finishJob(job.id, 'failed', { errorMessage: message, durationMs });
      await failTask(job, message);
    } finally {
      clearInterval(heartbeat);
      current = null;
    }
  }

  async function tick(): Promise<void> {
    const failed = await repo.recoverStale(new Date(Date.now() - STALE_AFTER_MS), MAX_ATTEMPTS);
    for (const job of failed) await failTask(job, 'Proses AI terhenti berulang kali.');
    for (;;) {
      if (stopped) return;
      // Another module's AI job is running: try again on the next poll.
      const release = slot.tryAcquire('pm-hq');
      if (!release) return;
      try {
        let job: PmAiJobRow | null;
        try {
          job = await repo.claimNext();
        } catch (error) {
          if (isUniqueViolation(error)) return; // another claim won the single running slot
          throw error;
        }
        if (!job) return;
        const project = await repo.findProject(job.projectId);
        slot.describe(
          release,
          `PM HQ · ${PM_JOB_KIND_LABELS[job.kind]}${project ? `: ${project.title}` : ''}`,
        );
        await execute(job);
      } finally {
        release();
      }
    }
  }

  function runTick(): void {
    wakeRequested = false;
    inFlight = tick()
      .catch((error: unknown) => logger.error('PM HQ worker tick failed', { error }))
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
      logger.info('PM HQ worker started', { intervalMs });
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
    cancel(jobId) {
      if (current?.jobId !== jobId) return false;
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
