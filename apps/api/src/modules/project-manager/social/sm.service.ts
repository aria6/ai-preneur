import {
  and,
  eq,
  ne,
  pmSmCampaigns,
  pmSmThemes,
  type Database,
  type DatabaseExecutor,
  type PmDocumentRow,
  type PmProjectRow,
  type PmSmCampaignRow,
  type PmSmContentRow,
  type PmSmRenderRow,
} from '@ai-preneur/database';
import {
  type SmAccountOptionDto,
  type SmCampaignDto,
  type SmContentDto,
  type SmLanguage,
  type SmMandateDetailResponse,
  type SmMandateItemDto,
  type SmStrategyContent,
  type SmStrategyDto,
  ERROR_CODES,
  needsDirection,
  recipeScreens,
  SM_BACKDROPS,
  SM_REVIEW_DEADLINE_MINUTES,
  type SmApproveContentRequest,
  type SmEvaluationContent,
  type SmVideoRecipe,
  type SmRenderDto,
  type SmTemplate,
  type SmVoiceDto,
  type SmVoicePreviewRequest,
  type SmVideoSettings,
  type SmVisualStyle,
  type SmVoiceSettings,
  type startSmCampaignRequestSchema,
} from '@ai-preneur/shared';
import type { z } from 'zod';

import { kitExamples, listEdgeVoices, previewVoice } from '@ai-preneur/video';

import type { VideoConfig } from '../../../config/env.js';
import { AppError, conflict, notFound } from '../../../core/errors.js';
import { campaignMediaPrefix, type MediaStorage } from '../../../core/media-storage.js';
import type { Logger } from '../../../core/logger.js';
import type { AuthContext } from '../../iam/index.js';
import {
  AccountUnavailableError,
  type SocialAccountOption,
  type SocialMediaLookup,
} from '../../social-media/index.js';
import { toActiveJobDto, toMandateDto } from '../pm.mappers.js';
import { createPmRepository } from '../pm.repository.js';
import type { PmWorker } from '../pm.worker.js';
import { queueJob } from '../pm.workflow.js';
import { directedSampleRecipe, sampleRecipe, VOICE_PREVIEW_TEXT } from './sm-samples.js';
import {
  campaignRenderLook,
  campaignVoice,
  openContentReview,
  queueContentRender,
} from './sm.content.js';
import {
  findTheme,
  listThemes,
  normalizeThemeRef,
  themeIdOf,
  themeRef,
  toThemeDto,
} from './sm.themes.js';
import type { RenderWorker } from './sm.render-worker.js';
import { JOB_RETRY_AFTER_MS, type CampaignRunner } from './sm.runner.js';
import { withScreen } from './sm.director.js';
import { createSmRepository, type MandateWithProject } from './sm.repository.js';
import {
  campaignHolderRef,
  cancelOpenCampaign,
  isResolvedTask,
  mandatePrerequisites,
  scheduledAt,
  todayWib,
} from './sm.workflow.js';

type StartInput = z.output<typeof startSmCampaignRequestSchema>;

/** A content piece must be at least this far away when the calendar is approved. */
const MIN_LEAD_MS = 60 * 60_000;

const iso = (value: Date | null) => value?.toISOString() ?? null;

function toCampaignDto(campaign: PmSmCampaignRow): SmCampaignDto {
  return {
    id: campaign.id,
    status: campaign.status,
    accountId: campaign.accountId,
    accountUsername: campaign.accountUsername,
    language: campaign.language as SmLanguage,
    startDate: campaign.startDate,
    voice: campaignVoice(campaign).voice,
    voiceRate: campaign.voiceRate,
    voicePitch: campaign.voicePitch,
    theme: normalizeThemeRef(campaign.videoPalette),
    themeByOwner: campaign.videoThemeByOwner,
    themeSuggestion: campaign.videoThemeSuggestion
      ? {
          theme: normalizeThemeRef(campaign.videoThemeSuggestion),
          reason: campaign.videoThemeReason ?? '',
        }
      : null,
    music: campaign.videoMusic,
    backdrop: SM_BACKDROPS.find((name) => name === campaign.videoBackdrop) ?? null,
    createdAt: campaign.createdAt.toISOString(),
    completedAt: iso(campaign.completedAt),
  };
}

function toRenderDto(render: PmSmRenderRow, queue: { id: string }[]): SmRenderDto {
  const position = queue.findIndex((entry) => entry.id === render.id);
  return {
    id: render.id,
    kind: render.kind,
    template: render.template as SmTemplate,
    visualStyle: renderStyle(render),
    status: render.status,
    progress: render.progress,
    queuePosition: position >= 0 ? position : null,
    durationSec: render.durationSec,
    sizeBytes: render.sizeBytes,
    errorMessage: render.errorMessage,
    createdAt: render.createdAt.toISOString(),
    finishedAt: iso(render.finishedAt),
  };
}

const renderStyle = (render: PmSmRenderRow): SmVisualStyle =>
  (render.recipe as Partial<SmVideoRecipe> | null)?.visualStyle === 'animasi-2d'
    ? 'animasi-2d'
    : 'teks';

/** Two recipes make the same video (cover title, caption and hashtags aside). */
const videoKey = (recipe: SmVideoRecipe) =>
  canonical({
    ...recipe,
    visualStyle: recipe.visualStyle ?? 'teks',
    musicMood: recipe.musicMood ?? null,
    coverTitle: '',
    caption: '',
    hashtags: [],
  });

function sameVideo(a: SmVideoRecipe, b: SmVideoRecipe): boolean {
  return videoKey(a) === videoKey(b);
}

/** JSON with sorted keys (jsonb does not keep key order); empty values dropped. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.entries(value)
      .filter(([, item]) => item !== undefined && item !== '')
      .toSorted(([x], [y]) => x.localeCompare(y))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(',')}}`;
  return JSON.stringify(value ?? null);
}

/** Latest sample per template and visual style. */
function latestSamples(rows: PmSmRenderRow[]): PmSmRenderRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = `${row.template}:${renderStyle(row)}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

const VOICE_CACHE_MS = 24 * 3_600_000;

/** Review actions end 30 minutes before the time (the Publisher lock). */
/**
 * The owner's edited script with the screens whose scene plan changed marked for the
 * Sutradara Adegan, or null when there is nothing to direct (render right away).
 */
function markChangedPlans(
  current: SmVideoRecipe | null,
  next: SmVideoRecipe,
  enabled: boolean,
): SmVideoRecipe | null {
  if (!enabled || next.visualStyle !== 'animasi-2d') return null;
  const before = current ? recipeScreens(current) : [];
  let marked = next;
  recipeScreens(next).forEach((segment, index) => {
    const plan = segment.plan?.trim() ?? '';
    if (!plan || plan === (before[index]?.plan?.trim() ?? '') || !segment.scene) return;
    marked = withScreen(marked, index, {
      ...segment,
      scene: { ...segment.scene, status: 'pending', note: undefined },
    });
  });
  return recipeScreens(marked).some(needsDirection) ? marked : null;
}

/** Back to the Sutradara Adegan (screens marked `pending`), then render and review. */
async function directAgain(
  tx: DatabaseExecutor,
  campaign: PmSmCampaignRow,
  content: PmSmContentRow,
  recipe: SmVideoRecipe,
  userId: string,
): Promise<void> {
  await createSmRepository(tx).updateContent(content.id, {
    status: 'scripting',
    recipe,
    revisionNote: null,
    errorMessage: null,
    approvedAt: null,
    approvedById: null,
    // The owner is waiting: it goes first and renders right away.
    rushRequestedAt: content.rushRequestedAt ?? new Date(),
  });
  const pm = createPmRepository(tx);
  await pm.resolveDecision(content.id, 'revised', userId);
  const last = await pm.lastJob(campaign.projectId, 'sm_produce');
  if (last?.status !== 'queued' && last?.status !== 'running')
    await queueJob(tx, {
      projectId: campaign.projectId,
      kind: 'sm_produce',
      requestedById: userId,
    });
}

function requireBeforeDeadline(content: PmSmContentRow): void {
  if (content.scheduledAt.getTime() - Date.now() < SM_REVIEW_DEADLINE_MINUTES * 60_000)
    throw conflict(
      `Sudah kurang dari ${SM_REVIEW_DEADLINE_MINUTES} menit sebelum jadwal. Jadwalkan ulang kontennya dulu.`,
    );
}

function toStrategyDto(doc: PmDocumentRow): SmStrategyDto {
  return {
    id: doc.id,
    version: doc.version,
    status: doc.status,
    source: doc.source,
    revisionNote: doc.revisionNote,
    createdAt: doc.createdAt.toISOString(),
    decidedAt: iso(doc.decidedAt),
    content: doc.content as SmStrategyContent,
  };
}

const withoutCode = (screen: SmVideoRecipe['hook']) =>
  screen.scene ? { ...screen, scene: { ...screen.scene, code: '' } } : screen;

/** Scene code stays on the server (it is large); the owner sees status, plan and notes. */
function withoutSceneCode(recipe: SmVideoRecipe): SmVideoRecipe {
  return {
    ...recipe,
    hook: withoutCode(recipe.hook),
    points: recipe.points.map(withoutCode),
    cta: withoutCode(recipe.cta),
  };
}

/** An edited script comes back without scene code: the stored scenes are put back. */
function restoreScenes(current: SmVideoRecipe | null, edited: SmVideoRecipe): SmVideoRecipe {
  if (!current) return edited;
  const stored = recipeScreens(current);
  let restored = edited;
  recipeScreens(edited).forEach((segment, index) => {
    const scene = stored[index]?.scene;
    if (segment.scene && !segment.scene.code && scene)
      restored = withScreen(restored, index, { ...segment, scene });
  });
  return restored;
}

function toContentDto(
  content: PmSmContentRow,
  renders: Map<string, PmSmRenderRow>,
  queue: { id: string }[],
): SmContentDto {
  const render = content.renderId ? renders.get(content.renderId) : undefined;
  return {
    id: content.id,
    ref: content.ref,
    scheduledAt: content.scheduledAt.toISOString(),
    pillar: content.pillar,
    title: content.title,
    summary: content.summary,
    brief: content.brief,
    template: content.template as SmTemplate,
    ownerEdited: content.ownerEdited,
    status: content.status,
    recipe: content.recipe ? withoutSceneCode(content.recipe as SmVideoRecipe) : null,
    revisionNote: content.revisionNote,
    rushRequested: content.rushRequestedAt !== null,
    render: render ? toRenderDto(render, queue) : null,
    errorMessage: content.errorMessage,
    approvedAt: iso(content.approvedAt),
    publishedAt: iso(content.publishedAt),
    externalUrl: content.externalUrl,
    mediaDeleted: content.mediaDeletedAt !== null,
  };
}

type ContentSummary = { ref: string; status: string; scheduledAt: Date };

/** Content progress of a campaign (null without a calendar). */
function contentStats(contents: readonly ContentSummary[]): SmMandateItemDto['contentStats'] {
  const counted = contents
    .filter((c) => c.status !== 'cancelled')
    .toSorted((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
  if (counted.length === 0) return null;
  const next = counted.find((c) => c.status !== 'published');
  return {
    total: counted.length,
    published: counted.filter((c) => c.status === 'published').length,
    review: counted.filter((c) => c.status === 'review').length,
    next: next ? { ref: next.ref, at: next.scheduledAt.toISOString() } : null,
  };
}

function toItem(
  row: MandateWithProject,
  campaign: PmSmCampaignRow | undefined,
  openDecisions: number,
  contents: readonly ContentSummary[] = [],
): SmMandateItemDto {
  return {
    mandate: toMandateDto(row.mandate),
    project: {
      id: row.project.id,
      title: row.project.title,
      goal: row.project.goal,
      status: row.project.status,
      durationDays: row.project.durationDays,
    },
    campaign: campaign ? toCampaignDto(campaign) : null,
    openDecisions,
    contentStats: campaign && campaign.status !== 'cancelled' ? contentStats(contents) : null,
  };
}

/** The campaign shown for a mandate: the open one, else the latest cancelled one. */
const campaignOf = (campaigns: PmSmCampaignRow[], mandateId: string) =>
  campaigns.find((c) => c.mandateId === mandateId && c.status !== 'cancelled') ??
  campaigns.find((c) => c.mandateId === mandateId);

/** Items whose owner text changed (or that are new) compared with the AI version. */
function editedRefs(original: SmStrategyContent, edited: SmStrategyContent): Set<string> {
  const before = new Map(original.contents.map((item) => [item.ref, item]));
  const refs = new Set<string>();
  for (const item of edited.contents) {
    const old = before.get(item.ref);
    if (
      !old ||
      old.title !== item.title ||
      old.summary !== item.summary ||
      old.pillar !== item.pillar
    )
      refs.add(item.ref);
  }
  return refs;
}

/** The mandate's open campaign, which must be in `status`. */
async function requireCampaign(
  tx: DatabaseExecutor,
  row: MandateWithProject,
  status: PmSmCampaignRow['status'],
  what: string,
): Promise<PmSmCampaignRow> {
  const campaign = await createSmRepository(tx).openCampaignOfMandate(row.mandate.id);
  if (!campaign) throw conflict('Campaign belum dimulai.');
  if (campaign.status !== status) throw conflict(`${what} tidak bisa dilakukan pada tahap ini.`);
  return campaign;
}

/** The approved plan becomes the campaign calendar (replacing the previous one). */
async function writeCalendar(
  tx: DatabaseExecutor,
  campaign: PmSmCampaignRow,
  plan: SmStrategyContent,
  ownerEdited: Set<string>,
): Promise<void> {
  const pillarName = new Map(plan.pillars.map((pillar) => [pillar.key, pillar.name]));
  const repo = createSmRepository(tx);
  await repo.deleteContents(campaign.id);
  await repo.insertContents(
    plan.contents
      .map((item, index) => ({
        item,
        index,
        at: scheduledAt(campaign.startDate, item.day, item.time),
      }))
      .toSorted((a, b) => a.at.getTime() - b.at.getTime() || a.index - b.index)
      .map(({ item, at }, order) => ({
        campaignId: campaign.id,
        ref: item.ref,
        sortOrder: order + 1,
        scheduledAt: at,
        pillar: pillarName.get(item.pillar) ?? item.pillar,
        title: item.title,
        summary: item.summary,
        brief: item.brief,
        template: item.template,
        ownerEdited: ownerEdited.has(item.ref),
      })),
  );
}

/**
 * Social Media Manager AIgent: the social media department of PM HQ. Turns a social
 * mandate into a campaign (account, language, start date) and gets its strategy &
 * calendar approved. Its AI job runs in the PM HQ worker (kind sm_strategy).
 */
export function createSmService(deps: {
  db: Database;
  logger: Logger;
  social: SocialMediaLookup;
  worker: Pick<PmWorker, 'wake' | 'cancel'> | null;
  media: MediaStorage;
  video: VideoConfig;
  renders: Pick<RenderWorker, 'wake' | 'refreshCover'> | null;
  runner: Pick<CampaignRunner, 'wake'> | null;
}) {
  const { db, logger, social, worker, media, video, renders, runner } = deps;
  let voiceCache: { at: number; items: SmVoiceDto[] } | null = null;
  const sm = createSmRepository(db);
  const pm = createPmRepository(db);

  /**
   * A campaign's account gets Admin Sosmed switched on (Mode Otomatis stays off unless the
   * owner turned it on). Best effort: never blocks the campaign.
   */
  async function enableAdmin(accountId: string): Promise<void> {
    try {
      await social.enableAdminSosmed(accountId);
    } catch (error) {
      logger.warn('Could not switch Admin Sosmed on for a campaign account', {
        accountId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Mandates are addressed by their project: one social media mandate per project. */
  async function requireMandate(projectId: string): Promise<MandateWithProject> {
    const row = await sm.findMandateOfProject(projectId);
    if (!row) throw notFound('Mandat tidak ditemukan.');
    return row;
  }

  /** Reserves the Instagram account for the campaign (one active user per account). */
  async function holdAccount(
    tx: DatabaseExecutor,
    campaignId: string,
    projectTitle: string,
    accountId: string,
  ): Promise<SocialAccountOption> {
    try {
      const account = await social.hold(tx, {
        accountId,
        holderRef: campaignHolderRef(campaignId),
        label: `campaign "${projectTitle}"`,
      });
      if (account.status !== 'connected')
        throw conflict('Akun ini perlu token baru. Perbarui di menu Akun Sosial Media.');
      return account;
    } catch (error) {
      if (error instanceof AccountUnavailableError) throw conflict(error.message);
      throw error;
    }
  }

  /** Runs `action` holding the project's row lock (same lock as PM HQ itself). */
  async function withMandate<T>(
    projectId: string,
    action: (tx: DatabaseExecutor, row: MandateWithProject, project: PmProjectRow) => Promise<T>,
  ): Promise<T> {
    const row = await requireMandate(projectId);
    const result = await db.transaction(async (tx) => {
      const project = await createPmRepository(tx).findProjectForUpdate(row.project.id);
      if (!project) throw notFound('Project tidak ditemukan.');
      return action(tx, row, project);
    });
    worker?.wake();
    runner?.wake();
    return result;
  }

  /** Runs `action` on a content of the project's running campaign (row locked). */
  async function withContent(
    projectId: string,
    contentId: string,
    action: (
      tx: DatabaseExecutor,
      campaign: PmSmCampaignRow,
      content: PmSmContentRow,
    ) => Promise<void>,
  ): Promise<void> {
    await withMandate(projectId, async (tx, row, project) => {
      if (project.status !== 'running') throw conflict('Project tidak sedang berjalan.');
      const txSm = createSmRepository(tx);
      const campaign = await txSm.openCampaignOfMandate(row.mandate.id);
      if (!campaign || campaign.status !== 'running')
        throw conflict('Campaign tidak sedang berjalan.');
      const content = await txSm.findContentForUpdate(contentId);
      if (!content || content.campaignId !== campaign.id) throw notFound('Konten tidak ditemukan.');
      await action(tx, campaign, content);
    });
  }

  async function detail(projectId: string): Promise<SmMandateDetailResponse> {
    const row = await requireMandate(projectId);
    const campaigns = await sm.campaignsOf([row.mandate.id]);
    const campaign = campaignOf(campaigns, row.mandate.id);
    const live = campaign && campaign.status !== 'cancelled' ? campaign : null;
    const [
      documents,
      contents,
      active,
      lastStrategy,
      lastProduce,
      tasks,
      samples,
      queue,
      counts,
      themes,
      lastTheme,
    ] = await Promise.all([
      pm.listDocuments(projectId),
      live ? sm.listContents(live.id) : [],
      pm.activeJobs(),
      pm.lastJob(projectId, 'sm_strategy'),
      pm.lastJob(projectId, 'sm_produce'),
      pm.listTasks(projectId),
      live ? sm.listSamples(live.id) : [],
      sm.queuedRenders(),
      sm.openDecisionCounts(),
      listThemes(db),
      pm.lastJob(projectId, 'sm_theme'),
    ]);
    const renders = new Map(
      (await sm.rendersByIds(contents.flatMap((c) => (c.renderId ? [c.renderId] : [])))).map(
        (render) => [render.id, render],
      ),
    );
    const activeJob = active.find(
      (job) => job.projectId === projectId && job.kind.startsWith('sm_'),
    );
    const last =
      campaign?.status === 'strategy_drafting'
        ? lastStrategy
        : contents.some((c) => c.status === 'scripting')
          ? lastProduce
          : undefined;
    const failed = !activeJob && last?.status === 'failed';
    const adminAccountId = live?.accountId ?? null;
    let adminSosmed: SmMandateDetailResponse['adminSosmed'] = null;
    if (adminAccountId) {
      try {
        adminSosmed = { accountId: adminAccountId, ...(await social.adminStatus(adminAccountId)) };
      } catch (error) {
        logger.warn('Admin Sosmed status unavailable', {
          accountId: adminAccountId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return {
      adminSosmed,
      ...toItem(row, campaign, counts.get(projectId) ?? 0, live ? contents : []),
      strategies:
        campaign && campaign.status !== 'cancelled'
          ? documents
              .filter((doc) => doc.kind === 'sm_strategy' && doc.createdAt >= campaign.createdAt)
              .map(toStrategyDto)
          : [],
      contents: contents.map((content) => toContentDto(content, renders, queue)),
      evaluations: live
        ? documents
            .filter((doc) => doc.kind === 'sm_evaluation' && doc.createdAt >= live.createdAt)
            .map((doc) => ({
              id: doc.id,
              content: doc.content as SmEvaluationContent,
              createdAt: doc.createdAt.toISOString(),
            }))
            .toSorted((a, b) => b.content.week - a.content.week)
        : [],
      activeJob: toActiveJobDto(activeJob),
      samples: latestSamples(samples).map((render) => toRenderDto(render, queue)),
      themes: themes
        .map((theme) => toThemeDto(theme, live?.id ?? null))
        .toSorted((a, b) => Number(b.forThisCampaign) - Number(a.forThisCampaign)),
      themeJob:
        live && lastTheme && lastTheme.createdAt >= live.createdAt
          ? lastTheme.status === 'queued' || lastTheme.status === 'running'
            ? { status: lastTheme.status, message: null }
            : lastTheme.status === 'failed'
              ? { status: 'failed', message: lastTheme.errorMessage ?? 'Proses AI gagal.' }
              : null
          : null,
      prerequisites: mandatePrerequisites(tasks, row.mandate.id).map((task) => ({
        ref: task.ref,
        title: task.title,
        status: task.status,
        resolved: isResolvedTask(task),
      })),
      failure:
        failed && last
          ? {
              kind: last.kind,
              message: last.errorMessage ?? 'Proses AI gagal.',
              at: (last.finishedAt ?? last.createdAt).toISOString(),
              retryAt:
                last.kind === 'sm_produce'
                  ? new Date(
                      (last.finishedAt ?? last.createdAt).getTime() + JOB_RETRY_AFTER_MS,
                    ).toISOString()
                  : null,
            }
          : null,
    };
  }

  return {
    async list(): Promise<SmMandateItemDto[]> {
      const rows = await sm.listMandates();
      const campaigns = await sm.campaignsOf(rows.map((row) => row.mandate.id));
      const counts = await sm.openDecisionCounts();
      const shown = rows.map((row) => campaignOf(campaigns, row.mandate.id));
      const summaries = await sm.contentSummaries(
        shown.flatMap((campaign) => (campaign ? [campaign.id] : [])),
      );
      return rows.map((row, index) => {
        const campaign = shown[index];
        return toItem(
          row,
          campaign,
          counts.get(row.project.id) ?? 0,
          campaign ? summaries.filter((c) => c.campaignId === campaign.id) : [],
        );
      });
    },

    detail,

    /** Instagram accounts; the campaign's own reservation does not count as busy. */
    async accountOptions(projectId: string): Promise<SmAccountOptionDto[]> {
      const row = await requireMandate(projectId);
      const campaign = await sm.openCampaignOfMandate(row.mandate.id);
      return social.instagramAccounts(campaign ? campaignHolderRef(campaign.id) : undefined);
    },

    async start(
      auth: AuthContext,
      projectId: string,
      input: StartInput,
    ): Promise<SmMandateDetailResponse> {
      if (input.startDate <= todayWib())
        throw conflict('Tanggal mulai paling cepat besok, supaya ada waktu menyusun strategi.');

      await withMandate(projectId, async (tx, row, project) => {
        if (project.archivedAt) throw conflict('Project diarsip.');
        if (project.status !== 'running')
          throw conflict('Campaign hanya bisa dimulai saat project sedang berjalan.');
        const txSm = createSmRepository(tx);
        if (await txSm.openCampaignOfMandate(row.mandate.id))
          throw conflict('Campaign untuk mandat ini sudah dimulai.');
        const waiting = mandatePrerequisites(
          await createPmRepository(tx).listTasks(project.id),
          row.mandate.id,
        ).filter((task) => !isResolvedTask(task));
        if (waiting.length > 0)
          throw conflict(
            `Campaign baru bisa dimulai setelah ${waiting.map((task) => task.ref).join(', ')} selesai.`,
          );
        const campaign = await txSm.insertCampaign({
          projectId: project.id,
          mandateId: row.mandate.id,
          language: input.language,
          startDate: input.startDate,
          createdById: auth.user.id,
        });
        if (input.accountId) {
          const account = await holdAccount(tx, campaign.id, project.title, input.accountId);
          await txSm.updateCampaign(campaign.id, {
            accountId: account.id,
            accountUsername: account.username,
          });
        }
        await createPmRepository(tx).updateMandate(row.mandate.id, { status: 'in_progress' });
        await queueJob(tx, {
          projectId: project.id,
          kind: 'sm_strategy',
          requestedById: auth.user.id,
        });
      });
      logger.info('Social campaign started', { projectId, accountId: input.accountId ?? null });
      return detail(projectId);
    },

    /**
     * Attaches (or changes) the campaign's account. A new start date moves the whole
     * calendar; a campaign waiting for its account starts running.
     */
    async attachAccount(
      auth: AuthContext,
      projectId: string,
      input: { accountId: string; startDate?: string | undefined },
    ): Promise<SmMandateDetailResponse> {
      if (input.startDate !== undefined && input.startDate <= todayWib())
        throw conflict('Tanggal mulai paling cepat besok.');
      await withMandate(projectId, async (tx, row, project) => {
        if (project.archivedAt || project.status !== 'running')
          throw conflict('Project tidak sedang berjalan.');
        const txSm = createSmRepository(tx);
        const campaign = await txSm.openCampaignOfMandate(row.mandate.id);
        if (!campaign || campaign.status === 'completed')
          throw conflict('Tidak ada campaign aktif.');
        const startDate = input.startDate ?? campaign.startDate;
        if (
          campaign.status === 'running' &&
          startDate !== campaign.startDate &&
          (await txSm.listContents(campaign.id)).some(
            (item) => item.status !== 'planned' && item.status !== 'cancelled',
          )
        )
          throw conflict(
            'Produksi konten sudah berjalan, jadi hari pertama tidak bisa digeser. Jadwalkan ulang konten satu per satu.',
          );
        if (campaign.status === 'waiting_account' || campaign.status === 'running') {
          // The calendar exists: every planned content must still be ahead.
          const shiftDays = Math.round(
            (Date.parse(`${startDate}T00:00:00Z`) - Date.parse(`${campaign.startDate}T00:00:00Z`)) /
              86_400_000,
          );
          const first = (await txSm.listContents(campaign.id)).find(
            (item) => item.status === 'planned',
          );
          if (
            first &&
            first.scheduledAt.getTime() + shiftDays * 86_400_000 < Date.now() + MIN_LEAD_MS
          )
            throw conflict(
              'Jadwal konten pertama sudah lewat atau terlalu dekat. Pilih tanggal mulai baru supaya seluruh kalender ikut bergeser.',
            );
          await txSm.shiftContents(campaign.id, shiftDays);
        }
        const account = await holdAccount(tx, campaign.id, project.title, input.accountId);
        await txSm.updateCampaign(campaign.id, {
          accountId: account.id,
          accountUsername: account.username,
          startDate,
          ...(campaign.status === 'waiting_account' ? { status: 'running' as const } : {}),
        });
      });
      await enableAdmin(input.accountId);
      logger.info('Social campaign account attached', {
        projectId,
        accountId: input.accountId,
        userId: auth.user.id,
      });
      return detail(projectId);
    },

    async approveStrategy(
      auth: AuthContext,
      projectId: string,
      edited: SmStrategyContent | undefined,
    ): Promise<SmMandateDetailResponse> {
      // First approval with an account: the campaign starts running on it.
      let startedOn = null as string | null;
      await withMandate(projectId, async (tx, row, project) => {
        if (project.archivedAt || project.status !== 'running')
          throw conflict('Project tidak sedang berjalan.');
        const campaign = await requireCampaign(tx, row, 'strategy_review', 'Menyetujui strategi');
        const txPm = createPmRepository(tx);
        const pending = await txPm.findPendingDocument(project.id, 'sm_strategy');
        if (!pending) throw conflict('Tidak ada versi yang menunggu review.');
        const original = pending.content as SmStrategyContent;
        const plan = edited ?? original;

        const now = Date.now();
        const items = plan.contents.map((item, index) => ({
          ...item,
          index,
          at: scheduledAt(campaign.startDate, item.day, item.time),
        }));
        // Without an account the start date is chosen again when it is attached.
        const tooSoon = campaign.accountId
          ? items.filter((item) => item.at.getTime() < now + MIN_LEAD_MS)
          : [];
        if (tooSoon.length > 0)
          throw conflict(
            `Jadwal ${tooSoon.map((item) => item.ref).join(', ')} sudah lewat atau kurang dari 1 jam lagi. Geser hari/jamnya lewat "Ubah", atau minta revisi.`,
          );

        await txPm.resolveDecision(pending.id, 'approved', auth.user.id);
        // A revision after an earlier approval replaces that version.
        const earlier = await txPm.findApprovedDocument(project.id, 'sm_strategy');
        if (earlier) await txPm.setDocumentStatus(earlier.id, 'superseded');
        else startedOn = campaign.accountId;
        if (edited) {
          await txPm.setDocumentStatus(pending.id, 'superseded');
          await txPm.insertDocument({
            projectId: project.id,
            kind: 'sm_strategy',
            content: edited,
            source: 'edited',
            status: 'approved',
            decidedAt: new Date(),
          });
        } else {
          await txPm.setDocumentStatus(pending.id, 'approved');
        }

        const changed = edited ? editedRefs(original, edited) : new Set<string>();
        const txSm = createSmRepository(tx);
        await writeCalendar(tx, campaign, plan, changed);
        await txSm.updateCampaign(campaign.id, {
          status: campaign.accountId ? 'running' : 'waiting_account',
        });
        // First approval: the Desainer Tema proposes 3 themes (the first is applied).
        const lastTheme = await txPm.lastJob(project.id, 'sm_theme');
        if (!lastTheme || lastTheme.createdAt < campaign.createdAt)
          await queueJob(tx, { projectId: project.id, kind: 'sm_theme', requestedById: null });
      });
      worker?.wake();
      if (startedOn) await enableAdmin(startedOn);
      logger.info('Social campaign strategy approved', { projectId, edited: Boolean(edited) });
      return detail(projectId);
    },

    async reviseStrategy(
      auth: AuthContext,
      projectId: string,
      note: string,
    ): Promise<SmMandateDetailResponse> {
      await withMandate(projectId, async (tx, row, project) => {
        if (project.archivedAt || project.status !== 'running')
          throw conflict('Project tidak sedang berjalan.');
        const campaign = await createSmRepository(tx).openCampaignOfMandate(row.mandate.id);
        if (campaign?.status !== 'strategy_review' && campaign?.status !== 'waiting_account')
          throw conflict('Revisi strategi tidak bisa dilakukan pada tahap ini.');
        const txPm = createPmRepository(tx);
        if (campaign.status === 'strategy_review') {
          const pending = await txPm.findPendingDocument(project.id, 'sm_strategy');
          if (!pending) throw conflict('Tidak ada versi yang menunggu review.');
          await txPm.resolveDecision(pending.id, 'revised', auth.user.id);
          await txPm.setDocumentStatus(pending.id, 'superseded');
        }
        // An approved version (waiting for the account) stays until the new one is approved.
        await createSmRepository(tx).updateCampaign(campaign.id, { status: 'strategy_drafting' });
        await queueJob(tx, {
          projectId: project.id,
          kind: 'sm_strategy',
          revisionNote: note,
          requestedById: auth.user.id,
        });
      });
      return detail(projectId);
    },

    /** Changes the approved strategy before production (campaign waits for its account). */
    async editStrategy(
      auth: AuthContext,
      projectId: string,
      edited: SmStrategyContent,
    ): Promise<SmMandateDetailResponse> {
      await withMandate(projectId, async (tx, row, project) => {
        if (project.archivedAt || project.status !== 'running')
          throw conflict('Project tidak sedang berjalan.');
        const campaign = await requireCampaign(tx, row, 'waiting_account', 'Mengubah strategi');
        const txPm = createPmRepository(tx);
        const approved = await txPm.findApprovedDocument(project.id, 'sm_strategy');
        if (!approved) throw conflict('Belum ada strategi yang disetujui.');
        const previouslyEdited = (await createSmRepository(tx).listContents(campaign.id))
          .filter((item) => item.ownerEdited)
          .map((item) => item.ref);
        const changed = editedRefs(approved.content as SmStrategyContent, edited);
        for (const ref of previouslyEdited) changed.add(ref);
        await txPm.setDocumentStatus(approved.id, 'superseded');
        await txPm.insertDocument({
          projectId: project.id,
          kind: 'sm_strategy',
          content: edited,
          source: 'edited',
          status: 'approved',
          decidedAt: new Date(),
        });
        await writeCalendar(tx, campaign, edited, changed);
      });
      logger.info('Social campaign strategy edited', { projectId, userId: auth.user.id });
      return detail(projectId);
    },

    // ---- Voice & template samples -------------------------------------------------

    /** Edge TTS voices for Indonesian and English (plus multilingual), cached a day. */
    async voices(): Promise<SmVoiceDto[]> {
      if (voiceCache && Date.now() - voiceCache.at < VOICE_CACHE_MS) return voiceCache.items;
      try {
        const items = (await listEdgeVoices())
          .filter(
            (voice) =>
              voice.locale.startsWith('id-') ||
              voice.locale.startsWith('en-') ||
              voice.multilingual,
          )
          .toSorted(
            (a, b) => a.locale.localeCompare(b.locale) || a.shortName.localeCompare(b.shortName),
          );
        voiceCache = { at: Date.now(), items };
        return items;
      } catch (error) {
        throw new AppError({
          statusCode: 503,
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          message: `Daftar suara Edge TTS tidak bisa diambil: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    },

    /** "Coba dengar": a short MP3 in the chosen voice. */
    async previewVoice(input: SmVoicePreviewRequest): Promise<Buffer> {
      if (video.tts === 'silent')
        throw conflict('Suara narasi dimatikan di server (VIDEO_TTS_PROVIDER=silent).');
      try {
        return await previewVoice(VOICE_PREVIEW_TEXT[input.language], input);
      } catch (error) {
        throw new AppError({
          statusCode: 503,
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          message: `Suara tidak bisa dibuat: ${error instanceof Error ? error.message : String(error)}. Periksa kode suaranya.`,
        });
      }
    },

    async setVoice(
      auth: AuthContext,
      projectId: string,
      settings: SmVoiceSettings,
    ): Promise<SmMandateDetailResponse> {
      await withMandate(projectId, async (tx, row) => {
        const campaign = await createSmRepository(tx).openCampaignOfMandate(row.mandate.id);
        if (!campaign || campaign.status === 'completed')
          throw conflict('Tidak ada campaign aktif.');
        await createSmRepository(tx).updateCampaign(campaign.id, {
          voice: settings.voice,
          voiceRate: settings.rate,
          voicePitch: settings.pitch,
        });
      });
      logger.info('Social campaign voice set', {
        projectId,
        voice: settings.voice,
        userId: auth.user.id,
      });
      return detail(projectId);
    },

    /** Palette and backsound of the campaign's videos (used by the next renders). */
    async setVideoSettings(
      auth: AuthContext,
      projectId: string,
      settings: SmVideoSettings,
    ): Promise<SmMandateDetailResponse> {
      await withMandate(projectId, async (tx, row) => {
        const campaign = await createSmRepository(tx).openCampaignOfMandate(row.mandate.id);
        if (!campaign || campaign.status === 'completed')
          throw conflict('Tidak ada campaign aktif.');
        const themeId = themeIdOf(settings.theme);
        if (themeId && !(await findTheme(tx, themeId))) throw conflict('Tema tidak ditemukan.');
        await createSmRepository(tx).updateCampaign(campaign.id, {
          videoPalette: settings.theme,
          videoMusic: settings.music,
          ...(settings.backdrop !== undefined ? { videoBackdrop: settings.backdrop } : {}),
          // Saving another theme makes it the owner's: the Desainer Tema stops changing it.
          ...(settings.theme !== normalizeThemeRef(campaign.videoPalette)
            ? { videoThemeByOwner: true }
            : {}),
        });
      });
      logger.info('Social campaign video look set', {
        projectId,
        ...settings,
        userId: auth.user.id,
      });
      return detail(projectId);
    },

    /** "Buat tema dengan AI": 3 more themes (Desainer Tema), with an optional direction. */
    async requestThemes(
      auth: AuthContext,
      projectId: string,
      direction: string | undefined,
    ): Promise<SmMandateDetailResponse> {
      await withMandate(projectId, async (tx, row) => {
        const campaign = await createSmRepository(tx).openCampaignOfMandate(row.mandate.id);
        if (!campaign || campaign.status === 'completed')
          throw conflict('Tidak ada campaign aktif.');
        const last = await createPmRepository(tx).lastJob(projectId, 'sm_theme');
        if (last?.status === 'queued' || last?.status === 'running')
          throw conflict('Tema sedang dibuat, tunggu sebentar.');
        await queueJob(tx, {
          projectId,
          kind: 'sm_theme',
          revisionNote: direction?.trim() || null,
          requestedById: auth.user.id,
        });
      });
      worker?.wake();
      logger.info('Social campaign themes requested', { projectId, userId: auth.user.id });
      return detail(projectId);
    },

    /** Removes an AI theme no running campaign uses. */
    async deleteTheme(
      auth: AuthContext,
      projectId: string,
      themeId: string,
    ): Promise<SmMandateDetailResponse> {
      await requireMandate(projectId);
      const ref = themeRef(themeId);
      const users = await db
        .select({ id: pmSmCampaigns.id })
        .from(pmSmCampaigns)
        .where(
          and(
            eq(pmSmCampaigns.videoPalette, ref),
            ne(pmSmCampaigns.status, 'completed'),
            ne(pmSmCampaigns.status, 'cancelled'),
          ),
        );
      if (users.length > 0)
        throw conflict('Tema ini sedang dipakai campaign aktif. Pilih tema lain dulu.');
      await db.delete(pmSmThemes).where(eq(pmSmThemes.id, themeId));
      logger.info('Social theme deleted', { themeId, userId: auth.user.id });
      return detail(projectId);
    },

    /**
     * Renders a fixed sample in a template and visual style with the campaign's voice and
     * look (replaces the old one).
     */
    async requestSample(
      auth: AuthContext,
      projectId: string,
      template: SmTemplate,
      visualStyle: SmVisualStyle,
    ): Promise<SmMandateDetailResponse> {
      if (!video.renderEnabled)
        throw conflict('Render video dimatikan di server (VIDEO_RENDER_ENABLED).');
      const removed: string[] = [];
      await withMandate(projectId, async (tx, row) => {
        const txSm = createSmRepository(tx);
        const campaign = await txSm.openCampaignOfMandate(row.mandate.id);
        if (!campaign || campaign.status === 'completed')
          throw conflict('Tidak ada campaign aktif.');
        const previous = (await txSm.listSamples(campaign.id)).filter(
          (render) => render.template === template && renderStyle(render) === visualStyle,
        );
        if (previous.some((render) => render.status === 'queued' || render.status === 'running'))
          throw conflict('Contoh video gaya ini masih diproses.');
        for (const render of previous) {
          await txSm.deleteRender(render.id);
          removed.push(`${campaignMediaPrefix(campaign.id)}/${render.id}`);
        }
        await txSm.insertRender({
          campaignId: campaign.id,
          kind: 'sample',
          template,
          recipe:
            (visualStyle === 'animasi-2d' && campaign.language === 'id' && video.directorEnabled
              ? directedSampleRecipe(template, kitExamples())
              : null) ?? sampleRecipe(template, campaign.language as SmLanguage, visualStyle),
          voice: campaignRenderLook(campaign),
          requestedById: auth.user.id,
        });
      });
      for (const prefix of removed) await media.remove(prefix);
      renders?.wake();
      return detail(projectId);
    },

    /** Absolute path of a rendered file, for streaming to the browser. */
    async renderFile(renderId: string, file: 'video' | 'thumbnail'): Promise<string> {
      const render = await sm.findRender(renderId);
      const key = file === 'video' ? render?.videoKey : render?.thumbnailKey;
      if (!render || !key) throw notFound('Video tidak ditemukan.');
      return media.path(key);
    },

    // ---- Content review (owner) -----------------------------------------------------

    async approveContent(
      auth: AuthContext,
      projectId: string,
      contentId: string,
      edits: SmApproveContentRequest,
    ): Promise<SmMandateDetailResponse> {
      await withContent(projectId, contentId, async (tx, _campaign, content) => {
        if (content.status !== 'review')
          throw conflict('Konten ini tidak sedang menunggu ditinjau.');
        requireBeforeDeadline(content);
        const recipe = content.recipe as SmVideoRecipe;
        await createSmRepository(tx).updateContent(content.id, {
          status: 'approved',
          recipe: {
            ...recipe,
            caption: edits.caption ?? recipe.caption,
            hashtags: (edits.hashtags ?? recipe.hashtags).map((tag) => tag.replace(/^#/, '')),
          },
          approvedAt: new Date(),
          approvedById: auth.user.id,
          errorMessage: null,
          publishAttempts: 0,
          nextAttemptAt: null,
        });
        await createPmRepository(tx).resolveDecision(content.id, 'approved', auth.user.id);
      });
      runner?.wake();
      return detail(projectId);
    },

    /** Owner-edited script: rendered again, then reviewed again. */
    async editContentRecipe(
      auth: AuthContext,
      projectId: string,
      contentId: string,
      recipe: SmVideoRecipe,
    ): Promise<SmMandateDetailResponse> {
      if (!video.renderEnabled)
        throw conflict('Render video dimatikan di server (VIDEO_RENDER_ENABLED).');
      let coverOnly: string | null = null;
      let redirect = false;
      await withContent(projectId, contentId, async (tx, campaign, content) => {
        if (!['review', 'approved', 'postponed', 'failed'].includes(content.status))
          throw conflict('Naskah konten ini belum bisa diubah sekarang.');
        requireBeforeDeadline(content);
        const txSm = createSmRepository(tx);
        const current = content.recipe as SmVideoRecipe | null;
        const normalized = restoreScenes(current, {
          ...recipe,
          hashtags: recipe.hashtags.map((t) => t.replace(/^#/, '')),
        });
        const render = content.renderId ? await txSm.findRender(content.renderId) : undefined;
        // Only the cover title / caption / hashtags changed: the video stays as it is.
        if (
          current &&
          render?.status === 'succeeded' &&
          render.videoKey &&
          ['review', 'approved'].includes(content.status) &&
          sameVideo(current, normalized)
        ) {
          await txSm.updateContent(content.id, { recipe: normalized });
          if ((current.coverTitle ?? '') !== normalized.coverTitle) {
            await txSm.updateRender(render.id, { recipe: normalized });
            coverOnly = render.id;
          }
          return;
        }
        if (normalized.template !== content.template)
          await txSm.updateContent(content.id, { template: normalized.template });
        // A changed scene plan: its scene is written again before the render.
        const directed = markChangedPlans(current, normalized, video.directorEnabled);
        if (directed) {
          await directAgain(tx, campaign, content, directed, auth.user.id);
          redirect = true;
          return;
        }
        await queueContentRender(tx, campaign, content, normalized, auth.user.id);
      });
      if (redirect) {
        runner?.wake();
        return detail(projectId);
      }
      if (coverOnly) {
        if (!renders) throw conflict('Render video dimatikan di server (VIDEO_RENDER_ENABLED).');
        try {
          await renders.refreshCover(coverOnly);
        } catch (error) {
          throw conflict(
            `Judul cover tersimpan, tapi gambarnya gagal dibuat ulang: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      } else renders?.wake();
      return detail(projectId);
    },

    /**
     * "Produksi sekarang": a planned content is produced now instead of ~8 days before its
     * time; its video is rendered right away (not in the off-peak hours).
     */
    async produceContentNow(
      auth: AuthContext,
      projectId: string,
      contentId: string,
    ): Promise<SmMandateDetailResponse> {
      if (!video.renderEnabled)
        throw conflict('Render video dimatikan di server (VIDEO_RENDER_ENABLED).');
      await withContent(projectId, contentId, async (tx, campaign, content) => {
        if (content.status !== 'planned') throw conflict('Konten ini sudah diproduksi.');
        await createSmRepository(tx).updateContent(content.id, {
          status: 'scripting',
          rushRequestedAt: new Date(),
        });
        // Start the Creator now (a failed run an hour ago does not hold it back).
        const last = await createPmRepository(tx).lastJob(campaign.projectId, 'sm_produce');
        if (last?.status !== 'queued' && last?.status !== 'running')
          await queueJob(tx, {
            projectId: campaign.projectId,
            kind: 'sm_produce',
            requestedById: auth.user.id,
          });
      });
      logger.info('Social content produced now', { contentId, userId: auth.user.id });
      return detail(projectId);
    },

    /** "Minta revisi": the Creator writes the script again with the owner's note. */
    async reviseContent(
      auth: AuthContext,
      projectId: string,
      contentId: string,
      note: string,
    ): Promise<SmMandateDetailResponse> {
      await withContent(projectId, contentId, async (tx, _campaign, content) => {
        if (!['planned', 'review', 'approved', 'postponed', 'failed'].includes(content.status))
          throw conflict('Konten ini tidak bisa direvisi sekarang.');
        requireBeforeDeadline(content);
        await createSmRepository(tx).updateContent(content.id, {
          status: 'scripting',
          revisionNote: note,
          errorMessage: null,
          approvedAt: null,
          approvedById: null,
        });
        await createPmRepository(tx).resolveDecision(content.id, 'revised', auth.user.id);
      });
      runner?.wake();
      return detail(projectId);
    },

    /**
     * "Tulis ulang adegan": the Sutradara Adegan writes one screen's scene again (with the
     * owner's note), then the video is rendered and reviewed again. If the new scene fails
     * its checks, the one that worked stays.
     */
    async rewriteScene(
      auth: AuthContext,
      projectId: string,
      contentId: string,
      screen: number,
      note: string,
    ): Promise<SmMandateDetailResponse> {
      if (!video.renderEnabled || !video.directorEnabled)
        throw conflict('Sutradara Adegan dimatikan di server (VIDEO_DIRECTOR_ENABLED).');
      await withContent(projectId, contentId, async (tx, campaign, content) => {
        if (!['review', 'approved', 'postponed', 'failed'].includes(content.status))
          throw conflict('Adegan konten ini belum bisa ditulis ulang sekarang.');
        requireBeforeDeadline(content);
        const recipe = content.recipe as SmVideoRecipe | null;
        if (!recipe || recipe.visualStyle !== 'animasi-2d')
          throw conflict('Hanya video animasi 2D yang punya adegan.');
        const segment = recipeScreens(recipe)[screen];
        if (!segment) throw conflict('Layar tidak ditemukan.');
        if (!segment.plan?.trim()) throw conflict('Layar ini belum punya rencana adegan.');
        const previous = segment.scene;
        const updated = withScreen(recipe, screen, {
          ...segment,
          scene: {
            status: 'pending',
            code: previous?.code ?? '',
            sounds: previous?.sounds ?? [],
            hold: previous?.hold ?? 0,
            version: previous?.version ?? 0,
            ...(note ? { note } : {}),
            // Kept so a failed rewrite knows whether the old scene worked.
            ...(previous?.error ? { error: previous.error } : {}),
          },
        });
        await directAgain(tx, campaign, content, updated, auth.user.id);
      });
      runner?.wake();
      logger.info('Scene rewrite requested', { contentId, screen, userId: auth.user.id });
      return detail(projectId);
    },

    async rescheduleContent(
      auth: AuthContext,
      projectId: string,
      contentId: string,
      when: Date,
    ): Promise<SmMandateDetailResponse> {
      if (when.getTime() < Date.now() + 60 * 60_000)
        throw conflict('Jadwal baru paling cepat 1 jam dari sekarang.');
      await withContent(projectId, contentId, async (tx, campaign, content) => {
        const txSm = createSmRepository(tx);
        if (['publishing', 'published', 'cancelled'].includes(content.status))
          throw conflict('Konten ini tidak bisa dijadwalkan ulang.');
        await txSm.updateContent(content.id, {
          scheduledAt: when,
          remindedAt: null,
          nextAttemptAt: null,
          publishAttempts: 0,
        });
        if (content.status !== 'postponed' && content.status !== 'failed') return;
        const render = content.renderId ? await txSm.findRender(content.renderId) : undefined;
        const moved = { ...content, scheduledAt: when };
        if (content.recipe && render?.status === 'succeeded' && render.videoKey)
          await openContentReview(tx, campaign, moved);
        else {
          await createPmRepository(tx).resolveDecision(content.id, 'revised', auth.user.id);
          await txSm.updateContent(content.id, { status: 'planned', errorMessage: null });
        }
      });
      logger.info('Social content rescheduled', { contentId, userId: auth.user.id });
      runner?.wake();
      return detail(projectId);
    },

    async cancelContent(
      auth: AuthContext,
      projectId: string,
      contentId: string,
    ): Promise<SmMandateDetailResponse> {
      await withContent(projectId, contentId, async (tx, _campaign, content) => {
        if (['publishing', 'published', 'cancelled'].includes(content.status))
          throw conflict('Konten ini tidak bisa dibatalkan.');
        await createSmRepository(tx).updateContent(content.id, { status: 'cancelled' });
        await createPmRepository(tx).resolveDecision(content.id, 'cancelled', auth.user.id);
      });
      runner?.wake();
      return detail(projectId);
    },

    async retryStrategy(auth: AuthContext, projectId: string): Promise<SmMandateDetailResponse> {
      await withMandate(projectId, async (tx, row, project) => {
        await requireCampaign(tx, row, 'strategy_drafting', 'Mengulang proses AI');
        const last = await createPmRepository(tx).lastJob(project.id, 'sm_strategy');
        if (last && (last.status === 'queued' || last.status === 'running'))
          throw conflict('AI sedang mengerjakan ini.');
        await queueJob(tx, {
          projectId: project.id,
          kind: 'sm_strategy',
          revisionNote: last?.revisionNote ?? null,
          requestedById: auth.user.id,
        });
      });
      return detail(projectId);
    },

    /** Runs a failed content production (Creator / Sutradara Adegan) again now. */
    async retryProduce(auth: AuthContext, projectId: string): Promise<SmMandateDetailResponse> {
      await withMandate(projectId, async (tx, row, project) => {
        await requireCampaign(tx, row, 'running', 'Mengulang produksi konten');
        const last = await createPmRepository(tx).lastJob(project.id, 'sm_produce');
        if (last && (last.status === 'queued' || last.status === 'running'))
          throw conflict('AI sedang mengerjakan ini.');
        await queueJob(tx, {
          projectId: project.id,
          kind: 'sm_produce',
          requestedById: auth.user.id,
        });
      });
      logger.info('Content production retried', { projectId, userId: auth.user.id });
      return detail(projectId);
    },

    async cancel(auth: AuthContext, projectId: string): Promise<SmMandateDetailResponse> {
      const result = await withMandate(projectId, async (tx, row, project) => {
        const campaign = await createSmRepository(tx).openCampaignOfMandate(row.mandate.id);
        if (!campaign || campaign.status === 'completed')
          throw conflict('Tidak ada campaign aktif untuk dibatalkan.');
        return cancelOpenCampaign(tx, social, project.id, auth.user.id);
      });
      if (result.runningJobId) worker?.cancel(result.runningJobId);
      logger.info('Social campaign cancelled', { projectId, userId: auth.user.id });
      return detail(projectId);
    },
  };
}

export type SmService = ReturnType<typeof createSmService>;
