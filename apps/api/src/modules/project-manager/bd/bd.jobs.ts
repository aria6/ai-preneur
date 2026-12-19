import type { Database, PmAiJobRow, PmProjectRow } from '@ai-preneur/database';
import { BD_STAGE_LABELS, type PmCharterContent } from '@ai-preneur/shared';

import { AiError } from '../../../core/ai/llm-runner.js';
import type { Logger } from '../../../core/logger.js';
import type { BdStageContent } from '../ai/bd-prompts.js';
import type { PmAi } from '../ai/pm-ai.js';
import type { ProjectContext } from '../ai/prompts.js';
import { taskResultsOf } from '../pm.mappers.js';
import { createPmRepository } from '../pm.repository.js';
import { mandatePrerequisites } from '../social/sm.workflow.js';
import { createBdRepository } from './bd.repository.js';
import { calcOf, contentsOf } from './bd.workflow.js';

/** The job no longer applies (case cancelled / moved on): the worker marks it cancelled. */
export class BdJobDiscarded extends Error {}

export type BdJobs = ReturnType<typeof createBdJobs>;

/**
 * BD Manager AIgent job (kind bd_stage), run by the PM HQ worker: drafts the case's
 * current stage and puts it in front of the owner (Inbox Keputusan).
 */
export function createBdJobs(deps: { db: Database; logger: Logger; ai: PmAi }) {
  const { db, logger, ai } = deps;
  const pm = createPmRepository(db);
  const bd = createBdRepository(db);

  return {
    async stage(
      job: PmAiJobRow,
      project: PmProjectRow,
      context: ProjectContext,
      signal: AbortSignal,
    ): Promise<void> {
      const row = await bd.openCaseOfProject(project.id);
      if (!row || row.status !== 'drafting') throw new BdJobDiscarded();
      const stage = row.stage;
      const mandate = (await pm.listMandates(project.id)).find((m) => m.id === row.mandateId);
      if (!mandate) throw new AiError('Mandat business development tidak ditemukan.');
      const charter = (await pm.findApprovedDocument(project.id, 'charter'))?.content as
        PmCharterContent | undefined;
      const inputs = mandatePrerequisites(await pm.listTasks(project.id), mandate.id)
        .filter((task) => task.status === 'done')
        .flatMap((task) => {
          const result = taskResultsOf(task).at(-1);
          const content = result?.content ?? (task.note ? `Catatan owner: ${task.note}` : '');
          if (!content) return [];
          return [
            {
              ref: task.ref,
              title: task.title,
              summary: result?.summary ?? 'Dikerjakan manual oleh owner.',
              content,
            },
          ];
        });
      const contents = contentsOf(row);
      const settings = await bd.settings();
      const previous = contents[stage];

      const started = Date.now();
      const { content, meta } = await ai.bdStage(
        {
          stage,
          project: context,
          charter: charter ?? null,
          mandate: {
            summary: mandate.summary,
            scope: mandate.scope,
            deliverables: mandate.deliverables,
            successCriteria: mandate.successCriteria,
          },
          inputs,
          ...contents,
          calc: stage === 'conclusion' ? calcOf(row, settings) : null,
          capitalVersion: row.capitalVersion,
          settings,
          revision:
            job.revisionNote && previous
              ? { previous: previous as BdStageContent, note: job.revisionNote }
              : null,
        },
        signal,
      );

      await db.transaction(async (tx) => {
        const txPm = createPmRepository(tx);
        const txBd = createBdRepository(tx);
        await txPm.findProjectForUpdate(project.id);
        const finished = await txPm.finishJob(job.id, 'succeeded', {
          durationMs: Date.now() - started,
          meta,
        });
        const fresh = await txBd.findCaseForUpdate(row.id);
        if (!finished || !fresh || fresh.status !== 'drafting' || fresh.stage !== stage) return;
        await txBd.updateCase(row.id, { [stage]: content, status: 'review' });
        await txPm.insertDecision({
          projectId: project.id,
          kind: 'bd_stage_review',
          refId: row.id,
          title: `${BD_STAGE_LABELS[stage]} · ${project.title}`.slice(0, 300),
        });
      });
      logger.info('BD stage drafted', { projectId: project.id, stage });
    },
  };
}
