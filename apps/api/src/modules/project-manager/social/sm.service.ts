import {
  type Database,
  type DatabaseExecutor,
  type PmDocumentRow,
  type PmProjectRow,
  type PmSmCampaignRow,
  type PmSmContentRow,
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
  type SmTemplate,
  type startSmCampaignRequestSchema,
} from '@ai-preneur/shared';
import type { z } from 'zod';

import { conflict, notFound } from '../../../core/errors.js';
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
    createdAt: campaign.createdAt.toISOString(),
    completedAt: iso(campaign.completedAt),
  };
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

function toContentDto(content: PmSmContentRow): SmContentDto {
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
  };
}

function toItem(row: MandateWithProject, campaign: PmSmCampaignRow | undefined): SmMandateItemDto {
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
    openDecisions: campaign?.status === 'strategy_review' ? 1 : 0,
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
}) {
  const { db, logger, social, worker } = deps;
  const sm = createSmRepository(db);
  const pm = createPmRepository(db);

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
    return result;
  }

  async function detail(projectId: string): Promise<SmMandateDetailResponse> {
    const row = await requireMandate(projectId);
    const campaigns = await sm.campaignsOf([row.mandate.id]);
    const campaign = campaignOf(campaigns, row.mandate.id);
    const [documents, contents, active, last, tasks] = await Promise.all([
      pm.listDocuments(projectId),
      campaign && campaign.status !== 'cancelled' ? sm.listContents(campaign.id) : [],
      pm.activeJobs(),
      pm.lastJob(projectId, 'sm_strategy'),
      pm.listTasks(projectId),
    ]);
    const activeJob = active.find(
      (job) => job.projectId === projectId && job.kind === 'sm_strategy',
    );
    const failed =
      campaign?.status === 'strategy_drafting' && !activeJob && last?.status === 'failed';
    return {
      ...toItem(row, campaign),
      strategies:
        campaign && campaign.status !== 'cancelled'
          ? documents
              .filter((doc) => doc.kind === 'sm_strategy' && doc.createdAt >= campaign.createdAt)
              .map(toStrategyDto)
          : [],
      contents: contents.map(toContentDto),
      activeJob: toActiveJobDto(activeJob),
      prerequisites: mandatePrerequisites(tasks, row.mandate.id).map((task) => ({
        ref: task.ref,
        title: task.title,
        status: task.status,
        resolved: isResolvedTask(task),
      })),
      failure:
        failed && last
          ? {
              message: last.errorMessage ?? 'Proses AI gagal.',
              at: (last.finishedAt ?? last.createdAt).toISOString(),
            }
          : null,
    };
  }

  return {
    async list(): Promise<SmMandateItemDto[]> {
      const rows = await sm.listMandates();
      const campaigns = await sm.campaignsOf(rows.map((row) => row.mandate.id));
      return rows.map((row) => toItem(row, campaignOf(campaigns, row.mandate.id)));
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
      });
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
