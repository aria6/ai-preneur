import type { Database, DatabaseExecutor, PmProjectRow } from '@ai-preneur/database';
import {
  PM_CLOSED_STATUSES,
  type createPmProjectRequestSchema,
  type PmCharterContent,
  type PmDecisionCountResponse,
  type PmDecisionDto,
  type PmDraftDto,
  type PmDelegationContent,
  type PmIdeaLinksResponse,
  type PmIdeaSnapshot,
  type PmMandateProgress,
  type PmListFilter,
  type PmProjectDetailResponse,
  type PmProjectDto,
  type PmProjectSummaryDto,
  type PmReportContent,
  type updatePmOwnerTaskRequestSchema,
} from '@ai-preneur/shared';
import type { z } from 'zod';

import { conflict, notFound } from '../../core/errors.js';
import type { Logger } from '../../core/logger.js';
import type { AuthContext } from '../iam/index.js';
import {
  toDecisionDto,
  toDocumentDto,
  toJobDto,
  toMandateDto,
  toProjectDto,
  toProjectSummary,
  toTaskDto,
  type ProjectExtras,
} from './pm.mappers.js';
import { createPmRepository, type ActiveJob } from './pm.repository.js';
import type { PmDrafts } from './pm.drafts.js';
import type { PmWorker } from './pm.worker.js';
import { advanceProject, queueJob } from './pm.workflow.js';
import { campaignMediaPrefix, type MediaStorage } from '../../core/media-storage.js';
import type { SocialMediaLookup } from '../social-media/index.js';
import { createSmRepository } from './social/sm.repository.js';
import { cancelBdCase } from './bd/bd.workflow.js';
import { cancelOpenCampaign, releaseProjectAccounts } from './social/sm.workflow.js';

type CreateInput = z.output<typeof createPmProjectRequestSchema>;
type OwnerTaskInput = z.output<typeof updatePmOwnerTaskRequestSchema>;

/** What PM HQ needs from Bank Idea (provided by the composition of the router). */
export interface IdeaSource {
  find(id: string): Promise<{
    title: string;
    summary: string;
    latestScore: number | null;
    latestLabel: PmIdeaSnapshot['latestLabel'];
    archived: boolean;
  } | null>;
  markExecuted(id: string): Promise<void>;
}

const NO_STALE = { tasks: new Set<string>(), mandates: new Set<string>() };

/**
 * Items whose owner-facing text the owner changed (or added) compared with the AI's
 * version: their AI instruction must be rewritten. Owner tasks have no AI executor.
 */
function staleItems(
  original: PmDelegationContent,
  edited: PmDelegationContent,
): { tasks: Set<string>; mandates: Set<string> } {
  const taskView = (task: PmDelegationContent['tasks'][number]) =>
    JSON.stringify([
      task.title,
      task.summary ?? '',
      task.why ?? '',
      task.outcome ?? '',
      task.assignee,
      task.department,
      task.dueDay,
      task.dependsOn,
    ]);
  const mandateView = (mandate: PmDelegationContent['mandates'][number]) =>
    JSON.stringify([
      mandate.summary ?? '',
      mandate.deliverables,
      mandate.successCriteria,
      mandate.deadlineDay,
    ]);
  const before = new Map(original.tasks.map((task) => [task.ref, taskView(task)]));
  const beforeMandates = new Map(original.mandates.map((m) => [m.department, mandateView(m)]));
  return {
    tasks: new Set(
      edited.tasks
        .filter(
          (task) =>
            task.assignee !== 'owner' &&
            (!task.description.trim() || before.get(task.ref) !== taskView(task)),
        )
        .map((task) => task.ref),
    ),
    mandates: new Set(
      edited.mandates
        .filter((m) => !m.scope.trim() || beforeMandates.get(m.department) !== mandateView(m))
        .map((m) => m.department),
    ),
  };
}

const isClosed = (project: PmProjectRow) => PM_CLOSED_STATUSES.includes(project.status);

/** The job shown for a project: its running one, else its first queued one. */
function jobsByProject(jobs: ActiveJob[]): Map<string, ActiveJob> {
  const map = new Map<string, ActiveJob>();
  for (const job of jobs) if (!map.has(job.projectId)) map.set(job.projectId, job);
  return map;
}

export function createPmService(deps: {
  db: Database;
  logger: Logger;
  ideas: IdeaSource;
  /** Null when PM_HQ_WORKER_ENABLED=false: jobs stay queued. */
  worker: Pick<PmWorker, 'wake' | 'cancel'> | null;
  drafts: PmDrafts;
  /** Releases a social campaign's account when the project is cancelled/deleted. */
  social: Pick<SocialMediaLookup, 'release'>;
  /** Rendered campaign videos, removed with the project. */
  media: MediaStorage;
}) {
  const { db, logger, ideas, worker, drafts, social, media } = deps;
  const repo = createPmRepository(db);

  async function extrasFor(): Promise<(id: string) => ProjectExtras> {
    const [decisions, counts, jobs] = await Promise.all([
      repo.openDecisionCounts(),
      repo.taskCounts(),
      repo.activeJobs(),
    ]);
    const byProject = jobsByProject(jobs);
    return (id) => ({
      openDecisions: decisions.get(id) ?? 0,
      taskCounts: counts.get(id) ?? { total: 0, done: 0 },
      activeJob: byProject.get(id),
    });
  }

  async function projectDto(id: string): Promise<PmProjectDto> {
    const project = await repo.findProject(id);
    if (!project) throw notFound('Project tidak ditemukan.');
    return toProjectDto(project, (await extrasFor())(id));
  }

  /**
   * Runs `action` in a transaction holding the project's row lock, so two clicks or a
   * worker result cannot interleave. Wakes the worker when the action queued AI work.
   */
  async function withProject<T>(
    id: string,
    action: (tx: DatabaseExecutor, project: PmProjectRow) => Promise<T>,
  ): Promise<T> {
    const result = await db.transaction(async (tx) => {
      const project = await createPmRepository(tx).findProjectForUpdate(id);
      if (!project) throw notFound('Project tidak ditemukan.');
      return action(tx, project);
    });
    worker?.wake();
    return result;
  }

  const requireStatus = (project: PmProjectRow, status: PmProjectRow['status'], what: string) => {
    if (project.archivedAt) throw conflict('Project diarsip. Pulihkan dulu.');
    if (project.status !== status) throw conflict(`${what} tidak bisa dilakukan pada tahap ini.`);
  };

  /** Approves the pending document (as is, or replaced by the owner's edited version). */
  async function approveDocument(
    tx: DatabaseExecutor,
    auth: AuthContext,
    project: PmProjectRow,
    kind: 'charter' | 'delegation' | 'report',
    edited: unknown,
  ): Promise<unknown> {
    const txRepo = createPmRepository(tx);
    const pending = await txRepo.findPendingDocument(project.id, kind);
    if (!pending) throw conflict('Tidak ada versi yang menunggu review.');
    await txRepo.resolveDecision(pending.id, 'approved', auth.user.id);
    if (edited === undefined) {
      await txRepo.setDocumentStatus(pending.id, 'approved');
      return pending.content;
    }
    await txRepo.setDocumentStatus(pending.id, 'superseded');
    await txRepo.insertDocument({
      projectId: project.id,
      kind,
      content: edited,
      source: 'edited',
      status: 'approved',
      decidedAt: new Date(),
    });
    return edited;
  }

  /** "Minta revisi AI": the pending version is set aside and a new AI version is queued. */
  async function reviseDocument(
    tx: DatabaseExecutor,
    auth: AuthContext,
    project: PmProjectRow,
    kind: 'charter' | 'delegation' | 'report',
    drafting: PmProjectRow['status'],
    note: string,
  ): Promise<void> {
    const txRepo = createPmRepository(tx);
    const pending = await txRepo.findPendingDocument(project.id, kind);
    if (!pending) throw conflict('Tidak ada versi yang menunggu review.');
    await txRepo.resolveDecision(pending.id, 'revised', auth.user.id);
    await txRepo.setDocumentStatus(pending.id, 'superseded');
    await txRepo.updateProject(project.id, { status: drafting });
    await queueJob(tx, {
      projectId: project.id,
      kind,
      revisionNote: note,
      requestedById: auth.user.id,
    });
  }

  async function requireTask(tx: DatabaseExecutor, projectId: string, taskId: string) {
    const task = await createPmRepository(tx).findTaskForUpdate(taskId);
    if (!task || task.projectId !== projectId) throw notFound('Tugas tidak ditemukan.');
    return task;
  }

  /** Social Media: the progress of each mandate's campaign (latest, cancelled ones skipped). */
  async function mandateProgress(projectId: string): Promise<Map<string, PmMandateProgress>> {
    const sm = createSmRepository(db);
    const result = new Map<string, PmMandateProgress>();
    const campaigns = (await sm.campaignsOfProject(projectId))
      .filter((campaign) => campaign.status !== 'cancelled')
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (const campaign of campaigns) {
      const contents = (await sm.listContents(campaign.id)).filter((c) => c.status !== 'cancelled');
      const count = (...statuses: string[]) =>
        contents.filter((c) => statuses.includes(c.status)).length;
      result.set(campaign.mandateId, {
        campaignStatus: campaign.status,
        published: count('published'),
        total: contents.length,
        review: count('review'),
        issues: count('postponed', 'failed'),
      });
    }
    return result;
  }

  return {
    // ---- Reading ----

    async list(filter: PmListFilter, bankIdeaId?: string): Promise<PmProjectSummaryDto[]> {
      const [projects, extras] = await Promise.all([
        repo.listProjects(filter, bankIdeaId),
        extrasFor(),
      ]);
      return projects.map((project) => toProjectSummary(project, extras(project.id)));
    },

    async detail(id: string): Promise<PmProjectDetailResponse> {
      const [project, documents, mandates, tasks, decisions, jobs] = await Promise.all([
        projectDto(id),
        repo.listDocuments(id),
        repo.listMandates(id),
        repo.listTasks(id),
        repo.listDecisions({ projectId: id }),
        repo.listJobs(id),
      ]);
      const progress = await mandateProgress(id);
      return {
        project,
        charters: documents
          .filter((doc) => doc.kind === 'charter')
          .map((doc) => toDocumentDto<PmCharterContent>(doc)),
        delegationPlans: documents
          .filter((doc) => doc.kind === 'delegation')
          .map((doc) => toDocumentDto<PmDelegationContent>(doc)),
        reports: documents
          .filter((doc) => doc.kind === 'report')
          .map((doc) => toDocumentDto<PmReportContent>(doc)),
        mandates: mandates.map((mandate) =>
          toMandateDto(mandate, progress.get(mandate.id) ?? null),
        ),
        tasks: tasks.map(toTaskDto),
        decisions: decisions.map(toDecisionDto).toReversed(),
        jobs: jobs.map(toJobDto),
      };
    },

    async decisions(status: 'open' | 'resolved'): Promise<PmDecisionDto[]> {
      return (await repo.listDecisions({ status, limit: status === 'resolved' ? 100 : 500 })).map(
        toDecisionDto,
      );
    },

    async decisionCount(): Promise<PmDecisionCountResponse> {
      return { open: await repo.countOpenDecisions() };
    },

    async ideaLinks(): Promise<PmIdeaLinksResponse> {
      return { items: await repo.ideaLinks() };
    },

    // ---- Draft from a command ----

    async startDraft(
      auth: AuthContext,
      command: string,
      bankIdeaId: string | null,
    ): Promise<PmDraftDto> {
      let idea: PmIdeaSnapshot | null = null;
      if (bankIdeaId) {
        const found = await ideas.find(bankIdeaId);
        if (!found) throw notFound('Ide di Bank Idea tidak ditemukan.');
        idea = {
          title: found.title,
          summary: found.summary,
          latestScore: found.latestScore,
          latestLabel: found.latestLabel,
        };
      }
      return drafts.start(auth.user.id, command, idea);
    },

    getDraft(auth: AuthContext, draftId: string): PmDraftDto {
      return drafts.get(draftId, auth.user.id);
    },

    cancelDraft(auth: AuthContext, draftId: string): void {
      drafts.cancel(draftId, auth.user.id);
    },

    // ---- Project lifecycle ----

    async create(auth: AuthContext, input: CreateInput): Promise<PmProjectDto> {
      let ideaSnapshot: PmIdeaSnapshot | null = null;
      if (input.bankIdeaId) {
        const idea = await ideas.find(input.bankIdeaId);
        if (!idea) throw notFound('Ide di Bank Idea tidak ditemukan.');
        if (idea.archived) throw conflict('Ide ini diarsip di Bank Idea. Pulihkan dulu.');
        ideaSnapshot = {
          title: idea.title,
          summary: idea.summary,
          latestScore: idea.latestScore,
          latestLabel: idea.latestLabel,
        };
      }
      const id = await db.transaction(async (tx) => {
        const project = await createPmRepository(tx).insertProject({
          command: input.command,
          title: input.title,
          goal: input.goal,
          objective: input.objective,
          durationDays: input.durationDays,
          bankIdeaId: input.bankIdeaId,
          ideaSnapshot,
          status: 'charter_drafting',
          createdById: auth.user.id,
        });
        await queueJob(tx, { projectId: project.id, kind: 'charter', requestedById: auth.user.id });
        return project.id;
      });
      if (input.bankIdeaId) {
        await ideas
          .markExecuted(input.bankIdeaId)
          .catch((error: unknown) =>
            logger.warn('Could not mark Bank Idea as executed', { error, projectId: id }),
          );
      }
      worker?.wake();
      logger.info('PM HQ project created', { projectId: id, userId: auth.user.id });
      return projectDto(id);
    },

    /** Re-queues the failed AI step of a *_drafting project. */
    async retry(auth: AuthContext, id: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        const kind =
          project.status === 'charter_drafting'
            ? 'charter'
            : project.status === 'delegation_drafting'
              ? 'delegation'
              : project.status === 'report_drafting'
                ? 'report'
                : null;
        if (project.status === 'running' && !project.archivedAt) {
          const txRepo = createPmRepository(tx);
          const [tasks, mandates, last] = await Promise.all([
            txRepo.listTasks(id),
            txRepo.listMandates(id),
            txRepo.lastJob(id, 'sync'),
          ]);
          const stale =
            tasks.some((t) => t.instructionStale && t.status !== 'cancelled') ||
            mandates.some((m) => m.instructionStale);
          if (!stale) throw conflict('Tidak ada proses AI yang bisa diulang.');
          if (last && (last.status === 'queued' || last.status === 'running'))
            throw conflict('AI sedang mengerjakan ini.');
          await queueJob(tx, { projectId: id, kind: 'sync', requestedById: auth.user.id });
          return;
        }
        if (!kind || project.archivedAt) throw conflict('Tidak ada proses AI yang bisa diulang.');
        const last = await createPmRepository(tx).lastJob(id, kind);
        if (last && (last.status === 'queued' || last.status === 'running'))
          throw conflict('AI sedang mengerjakan ini.');
        await queueJob(tx, {
          projectId: id,
          kind,
          revisionNote: last?.revisionNote ?? null,
          requestedById: auth.user.id,
        });
      });
      return projectDto(id);
    },

    async cancel(auth: AuthContext, id: string): Promise<PmProjectDto> {
      const running = await withProject(id, async (tx, project) => {
        if (isClosed(project)) throw conflict('Project sudah ditutup.');
        const txRepo = createPmRepository(tx);
        const job = await txRepo.cancelQueuedJobs(id);
        await txRepo.cancelOpenTasks(id);
        await txRepo.resolveProjectDecisions(id, null, auth.user.id);
        await txRepo.supersedePending(id, 'charter');
        await txRepo.supersedePending(id, 'delegation');
        await txRepo.supersedePending(id, 'report');
        // The social campaign stops too and its Instagram account is released.
        await cancelOpenCampaign(tx, social, id, auth.user.id);
        // The Business Case stops too.
        await cancelBdCase(tx, id, auth.user.id);
        await txRepo.updateProject(id, { status: 'cancelled', closedAt: new Date() });
        return job;
      });
      if (running) worker?.cancel(running.id);
      logger.info('PM HQ project cancelled', { projectId: id, userId: auth.user.id });
      return projectDto(id);
    },

    async setArchived(auth: AuthContext, id: string, archived: boolean): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        if (archived && !isClosed(project))
          throw conflict('Hanya project yang selesai atau dibatalkan yang bisa diarsip.');
        await createPmRepository(tx).updateProject(id, {
          archivedAt: archived ? new Date() : null,
        });
      });
      logger.info(archived ? 'PM HQ project archived' : 'PM HQ project unarchived', {
        projectId: id,
        userId: auth.user.id,
      });
      return projectDto(id);
    },

    async delete(auth: AuthContext, id: string): Promise<void> {
      let campaignIds: string[] = [];
      await withProject(id, async (tx, project) => {
        if (!isClosed(project))
          throw conflict('Batalkan project dulu sebelum menghapusnya permanen.');
        const txRepo = createPmRepository(tx);
        if (await txRepo.cancelQueuedJobs(id))
          throw conflict('AI masih menyelesaikan proses terakhir. Coba lagi sebentar.');
        await releaseProjectAccounts(tx, social, id);
        campaignIds = (await createSmRepository(tx).campaignsOfProject(id)).map((c) => c.id);
        await txRepo.deleteProject(id);
      });
      for (const campaignId of campaignIds) await media.remove(campaignMediaPrefix(campaignId));
      logger.info('PM HQ project deleted permanently', { projectId: id, userId: auth.user.id });
    },

    // ---- Charter ----

    async approveCharter(
      auth: AuthContext,
      id: string,
      edited: PmCharterContent | undefined,
    ): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'charter_review', 'Menyetujui charter');
        await approveDocument(tx, auth, project, 'charter', edited);
        await createPmRepository(tx).updateProject(id, { status: 'delegation_drafting' });
        await queueJob(tx, { projectId: id, kind: 'delegation', requestedById: auth.user.id });
      });
      logger.info('PM HQ charter approved', { projectId: id, edited: Boolean(edited) });
      return projectDto(id);
    },

    async reviseCharter(auth: AuthContext, id: string, note: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'charter_review', 'Revisi charter');
        await reviseDocument(tx, auth, project, 'charter', 'charter_drafting', note);
      });
      return projectDto(id);
    },

    // ---- Delegation plan ----

    async approveDelegation(
      auth: AuthContext,
      id: string,
      edited: PmDelegationContent | undefined,
    ): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'delegation_review', 'Menyetujui rencana delegasi');
        const original = (await createPmRepository(tx).findPendingDocument(id, 'delegation'))
          ?.content as PmDelegationContent | undefined;
        const plan = (await approveDocument(
          tx,
          auth,
          project,
          'delegation',
          edited,
        )) as PmDelegationContent;
        const txRepo = createPmRepository(tx);
        // What the owner changed (or added) needs its AI instruction rewritten first.
        const stale = edited && original ? staleItems(original, plan) : NO_STALE;
        const mandates = await txRepo.insertMandates(
          plan.mandates.map((mandate) => ({
            projectId: id,
            ...mandate,
            instructionStale: stale.mandates.has(mandate.department),
          })),
        );
        const mandateOf = new Map(mandates.map((m) => [m.department, m.id]));
        await txRepo.insertTasks(
          plan.tasks.map((task, index) => ({
            projectId: id,
            ref: task.ref,
            sortOrder: index + 1,
            title: task.title,
            summary: task.summary,
            why: task.why,
            outcome: task.outcome,
            ownerSteps: task.assignee === 'owner' ? task.ownerSteps : [],
            description: task.description,
            assignee: task.assignee,
            department: task.assignee === 'department' ? task.department : null,
            mandateId:
              task.assignee === 'department' && task.department
                ? (mandateOf.get(task.department) ?? null)
                : null,
            dependsOn: task.dependsOn,
            dueDay: task.dueDay,
            status: task.assignee === 'department' ? 'waiting_department' : 'todo',
            instructionStale: stale.tasks.has(task.ref),
          })),
        );
        await txRepo.updateProject(id, { status: 'running', startedAt: new Date() });
        if (stale.tasks.size > 0 || stale.mandates.size > 0)
          await queueJob(tx, { projectId: id, kind: 'sync', requestedById: auth.user.id });
        await advanceProject(tx, id, auth.user.id);
      });
      logger.info('PM HQ delegation approved, mandates sent', { projectId: id });
      return projectDto(id);
    },

    async reviseDelegation(auth: AuthContext, id: string, note: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'delegation_review', 'Revisi rencana delegasi');
        await reviseDocument(tx, auth, project, 'delegation', 'delegation_drafting', note);
      });
      return projectDto(id);
    },

    // ---- Tasks ----

    async approveTask(auth: AuthContext, id: string, taskId: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'running', 'Menerima hasil tugas');
        const task = await requireTask(tx, id, taskId);
        if (task.status !== 'review')
          throw conflict('Hasil tugas ini tidak sedang menunggu review.');
        const txRepo = createPmRepository(tx);
        await txRepo.updateTask(taskId, { status: 'done', completedAt: new Date() });
        await txRepo.resolveDecision(taskId, 'approved', auth.user.id);
        await advanceProject(tx, id, auth.user.id);
      });
      return projectDto(id);
    },

    async reviseTask(
      auth: AuthContext,
      id: string,
      taskId: string,
      note: string,
    ): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'running', 'Revisi hasil tugas');
        const task = await requireTask(tx, id, taskId);
        if (task.status !== 'review')
          throw conflict('Hasil tugas ini tidak sedang menunggu review.');
        const txRepo = createPmRepository(tx);
        await txRepo.resolveDecision(taskId, 'revised', auth.user.id);
        await txRepo.updateTask(taskId, { status: 'queued', errorMessage: null });
        await queueJob(tx, {
          projectId: id,
          kind: 'task',
          taskId,
          revisionNote: note,
          requestedById: auth.user.id,
        });
      });
      return projectDto(id);
    },

    async retryTask(auth: AuthContext, id: string, taskId: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'running', 'Mengulang tugas');
        const task = await requireTask(tx, id, taskId);
        if (task.assignee !== 'hq' || task.status !== 'failed')
          throw conflict('Hanya tugas HQ yang gagal yang bisa diulang.');
        const txRepo = createPmRepository(tx);
        const last = await txRepo.lastTaskJob(taskId);
        await txRepo.updateTask(taskId, { status: 'queued', errorMessage: null });
        await queueJob(tx, {
          projectId: id,
          kind: 'task',
          taskId,
          revisionNote: last?.revisionNote ?? null,
          requestedById: auth.user.id,
        });
      });
      return projectDto(id);
    },

    async cancelTask(auth: AuthContext, id: string, taskId: string): Promise<PmProjectDto> {
      const running = await withProject(id, async (tx, project) => {
        requireStatus(project, 'running', 'Membatalkan tugas');
        const task = await requireTask(tx, id, taskId);
        if (task.status === 'done' || task.status === 'cancelled')
          throw conflict('Tugas ini sudah selesai atau dibatalkan.');
        const txRepo = createPmRepository(tx);
        const job = await txRepo.cancelQueuedJobs(id, taskId);
        await txRepo.updateTask(taskId, { status: 'cancelled' });
        await txRepo.resolveDecision(taskId, 'cancelled', auth.user.id);
        await advanceProject(tx, id, auth.user.id);
        return job;
      });
      if (running) worker?.cancel(running.id);
      return projectDto(id);
    },

    async updateOwnerTask(
      auth: AuthContext,
      id: string,
      taskId: string,
      input: OwnerTaskInput,
    ): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'running', 'Mengubah tugas');
        const task = await requireTask(tx, id, taskId);
        if (task.assignee !== 'owner')
          throw conflict('Hanya tugas manual yang bisa diubah di sini.');
        await createPmRepository(tx).updateTask(taskId, {
          status: input.status,
          note: input.note,
          completedAt: input.status === 'done' ? new Date() : null,
        });
        await advanceProject(tx, id, auth.user.id);
      });
      return projectDto(id);
    },

    // ---- Final report ----

    async startReport(auth: AuthContext, id: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'running', 'Menyusun laporan akhir');
        const tasks = await createPmRepository(tx).listTasks(id);
        if (tasks.some((task) => task.status === 'queued' || task.status === 'running'))
          throw conflict('Tunggu tugas yang sedang dikerjakan AI selesai dulu.');
        if (tasks.some((task) => task.status === 'review'))
          throw conflict('Review dulu hasil tugas yang masih menunggu keputusan.');
        const sync = await createPmRepository(tx).lastJob(id, 'sync');
        if (sync && (sync.status === 'queued' || sync.status === 'running'))
          throw conflict('Tunggu AI selesai menyesuaikan instruksi dulu.');
        await createPmRepository(tx).updateProject(id, { status: 'report_drafting' });
        await queueJob(tx, { projectId: id, kind: 'report', requestedById: auth.user.id });
      });
      return projectDto(id);
    },

    /** Back to execution from the report step (e.g. more work is needed first). */
    async cancelReport(auth: AuthContext, id: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        if (project.status !== 'report_drafting' && project.status !== 'report_review')
          throw conflict('Project tidak sedang di tahap laporan akhir.');
        const txRepo = createPmRepository(tx);
        const last = await txRepo.lastJob(id, 'report');
        if (last?.status === 'running')
          throw conflict('AI sedang menyusun laporan. Tunggu selesai dulu.');
        if (last?.status === 'queued') await txRepo.cancelQueuedJobs(id);
        await txRepo.resolveProjectDecisions(id, ['report_review'], auth.user.id);
        await txRepo.supersedePending(id, 'report');
        await txRepo.updateProject(id, { status: 'running' });
      });
      return projectDto(id);
    },

    async approveReport(auth: AuthContext, id: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'report_review', 'Menyetujui laporan akhir');
        await approveDocument(tx, auth, project, 'report', undefined);
        // Nothing may stay waiting in the Inbox for a finished project.
        await createPmRepository(tx).resolveProjectDecisions(id, null, auth.user.id);
        await createPmRepository(tx).updateProject(id, {
          status: 'completed',
          closedAt: new Date(),
        });
      });
      logger.info('PM HQ project completed', { projectId: id, userId: auth.user.id });
      return projectDto(id);
    },

    async reviseReport(auth: AuthContext, id: string, note: string): Promise<PmProjectDto> {
      await withProject(id, async (tx, project) => {
        requireStatus(project, 'report_review', 'Revisi laporan akhir');
        await reviseDocument(tx, auth, project, 'report', 'report_drafting', note);
      });
      return projectDto(id);
    },
  };
}

export type PmService = ReturnType<typeof createPmService>;
