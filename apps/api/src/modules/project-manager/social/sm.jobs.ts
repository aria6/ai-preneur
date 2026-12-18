import {
  pmSmThemes,
  type Database,
  type DatabaseExecutor,
  type PmAiJobRow,
  type PmProjectRow,
  type PmSmCampaignRow,
  type PmSmContentRow,
} from '@ai-preneur/database';
import {
  needsDirection,
  recipeScreens,
  SM_AUDIENCE_LABEL_NAMES,
  SM_AUDIENCE_LABELS,
  SM_CONTENT_STATUS_LABELS,
  SM_LANGUAGE_LABELS,
  SM_PALETTE_COLORS,
  SM_PALETTES,
  type SmPaletteColors,
  type PmCharterContent,
  type SmEvaluationContent,
  type SmLanguage,
  type SmStrategyContent,
  type SmTemplate,
  type SmVideoRecipe,
} from '@ai-preneur/shared';

import { PictureLibrary } from '@ai-preneur/video';

import type { VideoConfig } from '../../../config/env.js';
import { AiError } from '../../../core/ai/llm-runner.js';
import type { Logger } from '../../../core/logger.js';
import type {
  SocialAudienceData,
  SocialMediaLookup,
  SocialPostSummary,
} from '../../social-media/index.js';
import type { PmAi } from '../ai/pm-ai.js';
import type { ProjectContext } from '../ai/prompts.js';
import { createPmRepository } from '../pm.repository.js';
import { taskResultsOf } from '../pm.mappers.js';
import { createSmRepository } from './sm.repository.js';
import { advanceProject } from '../pm.workflow.js';
import { contentWhen, queueContentRender } from './sm.content.js';
import { carryOverScenes, directContent } from './sm.director.js';
import type { VideoRepo } from './sm.video-repo.js';
import { listThemes, themeRef } from './sm.themes.js';
import { splitDistinctThemes } from '../ai/sm-designer.js';
import {
  campaignHolderRef,
  isResolvedTask,
  mandatePrerequisites,
  todayWib,
} from './sm.workflow.js';

const RECENT_POSTS = 12;

/** A script exists (and no revision is asked): only its scenes are left to direct. */
const scripted = (content: PmSmContentRow) =>
  content.recipe !== null && content.revisionNote === null;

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
  video: VideoConfig;
  /** Scene-code repository mirror, or null. */
  videoRepo: VideoRepo | null;
  /** Wakes the render worker after content renders were queued. */
  onRendersQueued: () => void;
}) {
  const { db, logger, ai, social, video, videoRepo, onRendersQueued } = deps;
  /** The Sutradara Adegan still has screens to write for this script. */
  const wantsDirection = (recipe: SmVideoRecipe) =>
    video.directorEnabled &&
    recipe.visualStyle === 'animasi-2d' &&
    recipeScreens(recipe).some(needsDirection);
  /** Shown in the campaign page while the job works (best effort). */
  const progress = (job: PmAiJobRow, text: string, contentId: string | null = null) => {
    void createPmRepository(db)
      .setJobProgress(job.id, text, contentId)
      .catch(() => undefined);
  };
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

  /** Sutradara Adegan for one scripted content, then its render. */
  async function directOne(
    job: PmAiJobRow,
    project: PmProjectRow,
    campaign: PmSmCampaignRow,
    content: PmSmContentRow,
    signal: AbortSignal,
  ): Promise<void> {
    const started = Date.now();
    const recipe = content.recipe as SmVideoRecipe;
    const directed = wantsDirection(recipe)
      ? await directContent({
          db,
          ai,
          logger,
          config: video,
          repo: videoRepo,
          campaign,
          content,
          projectTitle: project.title,
          recipe,
          signal,
          onProgress: (text) => progress(job, text, content.id),
        })
      : { recipe, meta: {} };
    await db.transaction(async (tx) => {
      const txPm = createPmRepository(tx);
      const txSm = createSmRepository(tx);
      await txPm.findProjectForUpdate(project.id);
      const finished = await txPm.finishJob(job.id, 'succeeded', {
        durationMs: Date.now() - started,
        meta: { contentId: content.id, ...directed.meta },
      });
      const current = await txSm.openCampaignOfProject(project.id);
      if (!finished || current?.id !== campaign.id || current.status !== 'running') return;
      const fresh = await txSm.findContentForUpdate(content.id);
      // Changed meanwhile (cancelled, a revision asked): leave it for the next run.
      if (!fresh || fresh.status !== 'scripting' || fresh.revisionNote !== null) return;
      await queueContentRender(tx, current, fresh, directed.recipe, null);
    });
    onRendersQueued();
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

    /** Creator: scripts for the contents waiting in "scripting", then their renders. */
    async produce(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal): Promise<void> {
      const campaign = await sm.openCampaignOfProject(project.id);
      if (!campaign || campaign.status !== 'running') throw new SmJobDiscarded();
      const scripting = (await sm.listContents(campaign.id))
        .filter((content) => content.status === 'scripting')
        // "Produksi sekarang" first, then by date.
        .toSorted(
          (a, b) =>
            Number(b.rushRequestedAt !== null) - Number(a.rushRequestedAt !== null) ||
            a.scheduledAt.getTime() - b.scheduledAt.getTime(),
        );
      if (scripting.length === 0) throw new SmJobDiscarded();
      const items = scripting.filter((content) => !scripted(content)).slice(0, CREATOR_BATCH);
      if (items.length === 0) {
        await directOne(job, project, campaign, scripting[0]!, signal);
        return;
      }
      const strategy = (await pm.findApprovedDocument(project.id, 'sm_strategy'))?.content as
        SmStrategyContent | undefined;
      if (!strategy) throw new AiError('Strategi campaign yang disetujui tidak ditemukan.');
      const lastEvaluation = (await pm.latestDocument(project.id, 'sm_evaluation'))?.content as
        SmEvaluationContent | undefined;
      const pillarName = new Map(strategy.pillars.map((p) => [p.key, p.name]));

      const started = Date.now();
      const library = new PictureLibrary();
      progress(job, `Menulis naskah ${items.length} konten…`);
      const { recipes, meta } = await ai.smCreator(
        {
          language: campaign.language as SmLanguage,
          accountUsername: campaign.accountUsername,
          strategy,
          recommendations: lastEvaluation?.recommendations ?? [],
          items: items.map((content) => ({
            ref: content.ref,
            when: contentWhen(content.scheduledAt),
            pillar: pillarName.get(content.pillar) ?? content.pillar,
            title: content.title,
            summary: content.summary,
            brief: content.brief,
            template: content.template as SmTemplate,
            ownerEdited: content.ownerEdited,
            visualStyle: null,
            revision: content.revisionNote
              ? {
                  note: content.revisionNote,
                  previous: (content.recipe as SmVideoRecipe | null) ?? null,
                }
              : null,
          })),
          pictures: library.names(),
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
        if (!finished || current?.id !== campaign.id || current.status !== 'running') return;
        for (const item of items) {
          const content = await txSm.findContentForUpdate(item.id);
          const recipe = recipes.get(item.ref);
          // Changed meanwhile (cancelled, a newer revision note): leave it for the next run.
          if (!content || !recipe || content.status !== 'scripting') continue;
          if (content.revisionNote !== item.revisionNote) continue;
          // A revision keeps the scenes of the screens it did not change.
          const revised =
            item.revisionNote && content.recipe
              ? carryOverScenes(content.recipe as SmVideoRecipe, recipe)
              : recipe;
          // Scenes to direct first (next run, one video at a time); otherwise render now.
          if (wantsDirection(revised))
            await txSm.updateContent(content.id, {
              recipe: revised,
              revisionNote: null,
              errorMessage: null,
            });
          else await queueContentRender(tx, current, content, revised, null);
        }
      });
      onRendersQueued();
    },

    /**
     * Desainer Tema: 3 themes for the campaign. Asked automatically when the strategy is
     * approved (the first one is applied unless the owner already chose a look), or by the
     * owner ("Buat tema dengan AI", with an optional direction in `revisionNote`).
     */
    async theme(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal): Promise<void> {
      const campaign = await sm.openCampaignOfProject(project.id);
      if (!campaign) throw new SmJobDiscarded();
      const strategy = (
        (await pm.findApprovedDocument(project.id, 'sm_strategy')) ??
        (await pm.latestDocument(project.id, 'sm_strategy'))
      )?.content as SmStrategyContent | undefined;
      // Candidates: the built-in palettes and the latest AI themes (this campaign's first).
      const allAiThemes = await listThemes(db);
      const aiThemes = allAiThemes
        .toSorted(
          (a, b) => Number(b.campaignId === campaign.id) - Number(a.campaignId === campaign.id),
        )
        .slice(0, 15);
      const candidates = [
        ...SM_PALETTES.map((key) => ({ ref: key as string, colors: SM_PALETTE_COLORS[key] })),
        ...aiThemes.map((theme) => ({
          ref: themeRef(theme.id),
          colors: { ...(theme.colors as SmPaletteColors), label: theme.name },
        })),
      ];
      const existing = candidates.map((candidate, index) => ({
        code: `T${index + 1}`,
        name: candidate.colors.label,
        colors: candidate.colors,
      }));
      // Every theme a new one is compared with (all AI themes, not only the prompt's 15).
      const pool = [
        ...SM_PALETTES.map((key) => ({ code: key as string, colors: SM_PALETTE_COLORS[key] })),
        ...allAiThemes.map((theme) => ({
          code: themeRef(theme.id),
          colors: theme.colors as SmPaletteColors,
        })),
      ];
      const input = {
        projectTitle: project.title,
        language: SM_LANGUAGE_LABELS[campaign.language as SmLanguage] ?? campaign.language,
        summary: strategy?.summary ?? project.title,
        audience: strategy?.audience ?? '-',
        pillars: strategy?.pillars.map((pillar) => pillar.name) ?? [],
        direction: job.revisionNote,
        existing,
      };
      const started = Date.now();
      const first = await ai.smThemes(input, signal);
      const { pick } = first;
      const split = splitDistinctThemes(first.themes, pool);
      const themes = split.kept.map((item) => item.theme);
      let meta: Record<string, unknown> = first.meta;
      // Look-alikes are dropped; ask once more for replacements that really differ.
      if (split.rejected.length > 0) {
        const rejectedNote = `Tema ini DITOLAK karena warnanya mirip tema yang sudah ada: ${split.rejected
          .map(
            (item) =>
              `${item.theme.name} (latar ${item.theme.colors.from}→${item.theme.colors.to})`,
          )
          .join(
            '; ',
          )}. Buat tema dengan warna latar yang benar-benar berbeda dari semua <tema_yang_ada>.`;
        const retry = await ai.smThemes(
          {
            ...input,
            direction: [job.revisionNote, rejectedNote].filter(Boolean).join('\n'),
            existing: [
              ...existing,
              ...themes.map((theme, index) => ({
                code: `B${index + 1}`,
                name: theme.name,
                colors: theme.colors,
              })),
            ],
          },
          signal,
        );
        meta = { ...first.meta, retry: retry.meta, rejected: split.rejected.length };
        const again = splitDistinctThemes(retry.themes, [
          ...pool,
          ...themes.map((theme, index) => ({ code: `B${index + 1}`, colors: theme.colors })),
        ]);
        themes.push(...again.kept.slice(0, 3 - themes.length).map((item) => item.theme));
      }
      // The AI's pick as a ref; a rejected new pick becomes the existing theme it resembles.
      const pickedNew = pick?.kind === 'new' ? pick.index : 0;
      const keptPosition = split.kept.findIndex((item) => item.index === pickedNew);
      const rejectedPick = split.rejected.find((item) => item.index === pickedNew);
      await db.transaction(async (tx) => {
        const txPm = createPmRepository(tx);
        await txPm.findProjectForUpdate(project.id);
        const finished = await txPm.finishJob(job.id, 'succeeded', {
          durationMs: Date.now() - started,
          meta,
        });
        if (!finished) return;
        const inserted =
          themes.length === 0
            ? []
            : await tx
                .insert(pmSmThemes)
                .values(
                  themes.map((theme) => ({
                    campaignId: campaign.id,
                    name: theme.name,
                    description: theme.description,
                    colors: theme.colors,
                  })),
                )
                .returning({ id: pmSmThemes.id });
        const newRef = (position: number) =>
          inserted[position] ? themeRef(inserted[position]!.id) : undefined;
        const chosen =
          pick?.kind === 'existing'
            ? candidates[Number(pick.code.slice(1)) - 1]?.ref
            : keptPosition >= 0
              ? newRef(keptPosition)
              : (rejectedPick?.like ?? newRef(0));
        if (!chosen) return;
        const current = await createSmRepository(tx).findCampaign(campaign.id);
        // The pick is always shown; applied when the strategy approval asked for it and the
        // owner has not saved a theme of their own.
        await createSmRepository(tx).updateCampaign(campaign.id, {
          videoThemeSuggestion: chosen,
          videoThemeReason: pick?.reason || null,
          ...(job.requestedById === null && !current?.videoThemeByOwner
            ? { videoPalette: chosen }
            : {}),
        });
      });
    },

    /** Weekly evaluation; the last one is the department's report to HQ. */
    async evaluate(job: PmAiJobRow, project: PmProjectRow, signal: AbortSignal): Promise<void> {
      const campaign = await sm.openCampaignOfProject(project.id);
      if (!campaign || campaign.status !== 'running') throw new SmJobDiscarded();
      const mandate = (await pm.listMandates(project.id)).find((m) => m.id === campaign.mandateId);
      const strategy = (await pm.findApprovedDocument(project.id, 'sm_strategy'))?.content as
        SmStrategyContent | undefined;
      if (!mandate || !strategy)
        throw new AiError('Mandat atau strategi campaign tidak ditemukan.');

      const contents = await sm.listContents(campaign.id);
      const week = campaign.evaluatedWeek + 1;
      const final = campaignFinished(contents);
      const periodStart = addDays(campaign.startDate, (week - 1) * 7);
      const lastDay = contents.reduce(
        (max, c) => (c.status === 'cancelled' ? max : Math.max(max, c.scheduledAt.getTime())),
        0,
      );
      const periodEnd = final
        ? todayWib(new Date(Math.max(lastDay, Date.parse(`${periodStart}T00:00:00+07:00`))))
        : addDays(campaign.startDate, week * 7 - 1);
      // Week 1 also takes content moved before day 1.
      const from = week === 1 ? 0 : Date.parse(`${periodStart}T00:00:00+07:00`);
      // The final report takes everything left, whatever its date.
      const to = final ? Infinity : Date.parse(`${periodEnd}T23:59:59+07:00`);
      const inPeriod = contents.filter(
        (c) => c.scheduledAt.getTime() >= from && c.scheduledAt.getTime() <= to,
      );

      let insightsError: string | null = null;
      let live: SocialPostSummary[] = [];
      const published = inPeriod.filter((c) => c.status === 'published');
      if (published.length > 0 && campaign.accountId) {
        try {
          live = await social.recentInstagramPosts(campaign.accountId, 25, true);
        } catch (error) {
          insightsError = (error instanceof Error ? error.message : String(error)).slice(0, 300);
        }
      }
      const posts = published.map((c) => {
        const post = live.find((p) => p.id === c.externalMediaId);
        return {
          ref: c.ref,
          title: c.title,
          url: c.externalUrl,
          views: post?.views ?? null,
          reach: post?.reach ?? null,
          likes: post?.likes ?? null,
          comments: post?.comments ?? null,
          shares: post?.shares ?? null,
          saved: post?.saved ?? null,
        };
      });
      // Suara audiens from Admin Sosmed: the week, or the whole campaign for the final report.
      let audience: SocialAudienceData | null = null;
      if (campaign.accountId) {
        try {
          audience = await social.audience(
            campaign.accountId,
            new Date(`${final ? campaign.startDate : periodStart}T00:00:00+07:00`),
            new Date(`${periodEnd}T23:59:59+07:00`),
          );
        } catch (error) {
          logger.warn('Campaign evaluation: audience summary unavailable', {
            projectId: project.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      const earlier = final
        ? (await pm.listDocuments(project.id))
            .filter((doc) => doc.kind === 'sm_evaluation')
            .map((doc) => doc.content as SmEvaluationContent)
            .map((e) => ({ week: e.week, summary: e.summary, learnings: e.learnings }))
            .toSorted((a, b) => a.week - b.week)
        : [];

      const started = Date.now();
      const {
        content: { audienceHighlights: highlights, ...content },
        meta,
      } = await ai.smEvaluation(
        {
          language: campaign.language as SmLanguage,
          accountUsername: campaign.accountUsername,
          week,
          final,
          periodStart,
          periodEnd,
          strategy,
          mandate: { summary: mandate.summary, successCriteria: mandate.successCriteria },
          posts,
          earlier,
          missed: inPeriod
            .filter((c) => ['postponed', 'failed', 'cancelled'].includes(c.status))
            .map((c) => ({
              ref: c.ref,
              title: c.title,
              status: SM_CONTENT_STATUS_LABELS[c.status],
              reason: c.errorMessage,
            })),
          insightsError,
          audience,
        },
        signal,
      );
      const evaluation: SmEvaluationContent = {
        week,
        final,
        periodStart,
        periodEnd,
        posts,
        ...content,
        audience: audience
          ? {
              enabled: audience.enabled,
              comments: audience.comments,
              dms: audience.dms,
              byLabel: audience.byLabel,
              unsorted: audience.unsorted,
              replied: audience.replied,
              waiting: audience.waiting,
              highlights,
            }
          : null,
      };

      let completed = false;
      await db.transaction(async (tx) => {
        const txPm = createPmRepository(tx);
        const txSm = createSmRepository(tx);
        await txPm.findProjectForUpdate(project.id);
        const finished = await txPm.finishJob(job.id, 'succeeded', {
          durationMs: Date.now() - started,
          meta,
        });
        const current = await txSm.openCampaignOfProject(project.id);
        if (!finished || current?.id !== campaign.id || current.status !== 'running') return;
        if (current.evaluatedWeek !== campaign.evaluatedWeek) return;
        const doc = await txPm.insertDocument({
          projectId: project.id,
          kind: 'sm_evaluation',
          content: evaluation,
          revisionNote: null,
          source: 'ai',
          meta,
        });
        await txPm.setDocumentStatus(doc.id, 'approved');
        await txSm.updateCampaign(campaign.id, { evaluatedWeek: week });
        if (!final || !campaignFinished(await txSm.listContents(campaign.id))) return;
        await completeCampaign(tx, current, evaluation);
        completed = true;
      });
      if (completed) logger.info('Social campaign completed', { projectId: project.id });
    },
  };

  /** Campaign done: report to HQ on the department's tasks, mandate completed, account freed. */
  async function completeCampaign(
    tx: DatabaseExecutor,
    campaign: PmSmCampaignRow,
    report: SmEvaluationContent,
  ): Promise<void> {
    const txPm = createPmRepository(tx);
    const now = new Date();
    const markdown = evaluationMarkdown(report);
    for (const task of await txPm.listTasks(campaign.projectId)) {
      if (task.mandateId !== campaign.mandateId || isResolvedTask(task)) continue;
      const results = taskResultsOf(task);
      await txPm.updateTask(task.id, {
        status: 'done',
        results: [
          ...results,
          {
            version: results.length + 1,
            summary: report.summary.split('\n')[0]!.slice(0, 500),
            content: markdown,
            sources: [],
            revisionNote: null,
            createdAt: now.toISOString(),
          },
        ],
      });
    }
    await createSmRepository(tx).updateCampaign(campaign.id, {
      status: 'completed',
      completedAt: now,
    });
    await txPm.updateMandate(campaign.mandateId, { status: 'completed' });
    await social.release(tx, campaignHolderRef(campaign.id));
    await advanceProject(tx, campaign.projectId, null);
  }
}

const CREATOR_BATCH = 7;

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Nothing left to produce, review or post (postponed/failed wait for the owner). */
export function campaignFinished(contents: readonly PmSmContentRow[]): boolean {
  return contents.every((c) => c.status === 'published' || c.status === 'cancelled');
}

const numberText = (value: number | null) =>
  value === null ? '–' : new Intl.NumberFormat('id-ID').format(value);

/** Suara audiens (Admin Sosmed) as a Markdown section, or '' for older evaluations. */
function audienceMarkdown(audience: SmEvaluationContent['audience']): string {
  if (!audience) return '';
  if (!audience.enabled) return '### Suara audiens\nAdmin Sosmed belum aktif untuk akun ini.';
  const labels = [
    ...SM_AUDIENCE_LABELS.filter((label) => audience.byLabel[label] > 0).map(
      (label) => `${SM_AUDIENCE_LABEL_NAMES[label]} ${audience.byLabel[label]}`,
    ),
    ...(audience.unsorted > 0 ? [`Belum dipilah ${audience.unsorted}`] : []),
  ].join(', ');
  return [
    '### Suara audiens',
    `${audience.comments} komentar dan ${audience.dms} DM${labels ? ` (${labels})` : ''}; ${audience.replied} dibalas, ${audience.waiting} masih menunggu keputusan owner.`,
    audience.highlights.map((h) => `- ${h}`).join('\n'),
  ]
    .filter(Boolean)
    .join('\n');
}

/** The evaluation as Markdown (the department's report on its HQ tasks). */
export function evaluationMarkdown(report: SmEvaluationContent): string {
  const rows = report.posts
    .map(
      (p) =>
        `| ${p.ref} | ${p.url ? `[${p.title.replace(/\|/g, '/')}](${p.url})` : p.title.replace(/\|/g, '/')} | ${numberText(p.views)} | ${numberText(p.reach)} | ${numberText(p.likes)} | ${numberText(p.comments)} | ${numberText(p.shares)} | ${numberText(p.saved)} |`,
    )
    .join('\n');
  const kpis = report.kpis
    .map(
      (k) =>
        `| ${k.metric} | ${k.target} | ${k.actual} | ${k.status === 'met' ? 'Tercapai' : k.status === 'not_met' ? 'Belum' : 'Belum jelas'} |`,
    )
    .join('\n');
  return [
    `## Laporan Social Media Manager AIgent (${report.periodStart} – ${report.periodEnd})`,
    report.summary,
    kpis
      ? `### Ukuran sukses\n| Ukuran | Target | Hasil | Status |\n|---|---|---|---|\n${kpis}`
      : '',
    rows
      ? `### Konten tayang (minggu terakhir)\n| Ref | Konten | Views | Reach | Like | Komentar | Share | Simpan |\n|---|---|---|---|---|---|---|---|\n${rows}`
      : '',
    audienceMarkdown(report.audience),
    report.learnings.length
      ? `### Pelajaran\n${report.learnings.map((l) => `- ${l}`).join('\n')}`
      : '',
    report.recommendations.length
      ? `### Langkah berikutnya\n${report.recommendations.map((r) => `- ${r}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export type SmJobs = ReturnType<typeof createSmJobs>;
