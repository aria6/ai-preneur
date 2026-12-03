import type { Database, PmAiJobRow, PmProjectRow } from '@ai-preneur/database';
import type { PmCharterContent, SmLanguage, SmStrategyContent } from '@ai-preneur/shared';

import { AiError } from '../../../core/ai/llm-runner.js';
import type { Logger } from '../../../core/logger.js';
import type { SocialMediaLookup, SocialPostSummary } from '../../social-media/index.js';
import type { PmAi } from '../ai/pm-ai.js';
import type { ProjectContext } from '../ai/prompts.js';
import { createPmRepository } from '../pm.repository.js';
import { taskResultsOf } from '../pm.mappers.js';
import { createSmRepository } from './sm.repository.js';
import { mandatePrerequisites } from './sm.workflow.js';

const RECENT_POSTS = 12;

/** Thrown when the job no longer applies (campaign cancelled meanwhile). */
export class SmJobDiscarded extends Error {}

const number = (value: number | null) =>
  value === null ? '–' : new Intl.NumberFormat('id-ID').format(value);

function describePost(post: SocialPostSummary): string {
  const day = post.timestamp ? post.timestamp.slice(0, 10) : '?';
  const caption = post.caption.replace(/\s+/g, ' ').trim().slice(0, 140);
  return `- ${day} (${post.productType ?? 'post'}) views ${number(post.views)}, reach ${number(post.reach)}, like ${number(post.likes)}, komentar ${number(post.comments)}, share ${number(post.shares)}, simpan ${number(post.saved)} — "${caption}"`;
}

/** Social Media Manager AI jobs, run by the PM HQ worker. */
export function createSmJobs(deps: {
  db: Database;
  logger: Logger;
  ai: PmAi;
  social: SocialMediaLookup;
}) {
  const { db, logger, ai, social } = deps;
  const pm = createPmRepository(db);
  const sm = createSmRepository(db);

  async function recentPosts(
    accountId: string | null,
  ): Promise<{ posts: string[] } | { error: string }> {
    if (!accountId) return { error: 'akun belum dipilih — susun strategi dari riset saja' };
    try {
      const posts = await social.recentInstagramPosts(accountId, RECENT_POSTS);
      return { posts: posts.map(describePost) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('Social campaign: recent posts unavailable', { accountId, message });
      return { error: message.slice(0, 300) };
    }
  }

  return {
    async strategy(
      job: PmAiJobRow,
      project: PmProjectRow,
      context: ProjectContext,
      signal: AbortSignal,
    ): Promise<void> {
      const campaign = await sm.openCampaignOfProject(project.id);
      if (!campaign || campaign.status !== 'strategy_drafting') throw new SmJobDiscarded();
      const mandate = (await pm.listMandates(project.id)).find((m) => m.id === campaign.mandateId);
      if (!mandate) throw new AiError('Mandat campaign tidak ditemukan.');
      const charter = (await pm.findApprovedDocument(project.id, 'charter'))?.content as
        PmCharterContent | undefined;
      const previous = job.revisionNote ? await pm.latestDocument(project.id, 'sm_strategy') : null;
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

      const started = Date.now();
      const { content, meta } = await ai.smStrategy(
        {
          project: context,
          charter: charter ?? null,
          mandate: {
            summary: mandate.summary,
            scope: mandate.scope,
            deliverables: mandate.deliverables,
            successCriteria: mandate.successCriteria,
            deadlineDay: mandate.deadlineDay,
          },
          campaign: {
            language: campaign.language as SmLanguage,
            startDate: campaign.startDate,
            accountUsername: campaign.accountUsername,
          },
          inputs,
          recentPosts: await recentPosts(campaign.accountId),
          revision:
            job.revisionNote && previous
              ? { previous: previous.content as SmStrategyContent, note: job.revisionNote }
              : null,
        },
        signal,
      );

      await db.transaction(async (tx) => {
        const txPm = createPmRepository(tx);
        const txSm = createSmRepository(tx);
        await txPm.findProjectForUpdate(project.id);
        const finished = await txPm.finishJob(job.id, 'succeeded', {
          durationMs: Date.now() - started,
          meta,
        });
        const current = await txSm.openCampaignOfProject(project.id);
        if (!finished || current?.id !== campaign.id || current.status !== 'strategy_drafting')
          return;
        await txPm.supersedePending(project.id, 'sm_strategy');
        const doc = await txPm.insertDocument({
          projectId: project.id,
          kind: 'sm_strategy',
          content,
          revisionNote: job.revisionNote,
          source: 'ai',
          meta,
        });
        await txPm.insertDecision({
          projectId: project.id,
          kind: 'sm_strategy_review',
          refId: doc.id,
          title: `Strategi & kalender campaign v${doc.version}`,
        });
        await txSm.updateCampaign(campaign.id, { status: 'strategy_review' });
      });
    },
  };
}

export type SmJobs = ReturnType<typeof createSmJobs>;
