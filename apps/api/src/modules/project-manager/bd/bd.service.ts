import type { Database, DatabaseExecutor, PmBdCaseRow, PmProjectRow } from '@ai-preneur/database';
import type { BD_EDITABLE_STAGES } from '@ai-preneur/shared';
import {
  BD_STAGE_LABELS,
  BD_STAGE_SCHEMAS,
  BD_STAGES,
  type BdCapitalContent,
  type BdCapitalVersion,
  type BdCaseDto,
  type BdConclusionContent,
  type BdMandateDetailResponse,
  type BdMandateItemDto,
  type BdPricingContent,
  type BdSettings,
  type BdStage,
} from '@ai-preneur/shared';

import type { z } from 'zod';

import { conflict, fieldError, notFound } from '../../../core/errors.js';
import type { Logger } from '../../../core/logger.js';
import { parseInput } from '../../../core/validation.js';
import type { AuthContext } from '../../iam/index.js';
import { toActiveJobDto, toMandateDto } from '../pm.mappers.js';
import { createPmRepository } from '../pm.repository.js';
import type { PmWorker } from '../pm.worker.js';
import { advanceProject, queueJob } from '../pm.workflow.js';
import { isResolvedTask, mandatePrerequisites } from '../social/sm.workflow.js';
import { createBdRepository, type BdMandateWithProject } from './bd.repository.js';
import { calcOf, contentsOf, reportBdCase } from './bd.workflow.js';

export type BdService = ReturnType<typeof createBdService>;

const REFRESH_NOTE =
  'Owner mengubah asumsi angka setelah kesimpulan ditulis. Tulis ulang kesimpulan dan risiko sesuai angka terbaru di <angka>.';

const nextStage = (stage: BdStage): BdStage | null =>
  BD_STAGES[BD_STAGES.indexOf(stage) + 1] ?? null;

/** The case shown for a mandate: the open one, else the latest cancelled one. */
const caseOf = (cases: PmBdCaseRow[], mandateId: string) =>
  cases.find((c) => c.mandateId === mandateId && c.status !== 'cancelled') ??
  cases.find((c) => c.mandateId === mandateId);

/** Validates the owner's version of a stage; refs are renumbered like the AI's. */
function ownerContent(stage: BdStage, content: unknown) {
  const parsed: unknown = parseInput(BD_STAGE_SCHEMAS[stage] as z.ZodType<unknown>, content);
  if (stage === 'capital') {
    const capital = parsed as BdCapitalContent;
    return { ...capital, items: capital.items.map((item, i) => ({ ...item, ref: `C${i + 1}` })) };
  }
  if (stage === 'pricing') {
    const pricing = parsed as BdPricingContent;
    return {
      ...pricing,
      products: pricing.products.map((product, i) => ({ ...product, ref: `P${i + 1}` })),
    };
  }
  return parsed;
}

/**
 * BD Manager AIgent: the Business Development department of PM HQ. A mandate becomes a
 * Business Case (started by PM HQ once the mandate's prerequisite tasks are done); the
 * owner reviews each stage here, can edit approved numbers, and sets Kriteria Proyeksi.
 */
export function createBdService(deps: {
  db: Database;
  logger: Logger;
  worker: Pick<PmWorker, 'wake' | 'cancel'> | null;
}) {
  const { db, logger, worker } = deps;
  const pm = createPmRepository(db);
  const bd = createBdRepository(db);

  async function requireMandate(projectId: string): Promise<BdMandateWithProject> {
    const row = await bd.findMandateOfProject(projectId);
    if (!row) throw notFound('Mandat tidak ditemukan.');
    return row;
  }

  /** Runs `action` on the open case, holding the project's row lock (like PM HQ). */
  async function withCase(
    projectId: string,
    action: (tx: DatabaseExecutor, row: PmBdCaseRow, project: PmProjectRow) => Promise<void>,
  ): Promise<BdMandateDetailResponse> {
    const mandate = await requireMandate(projectId);
    await db.transaction(async (tx) => {
      const project = await createPmRepository(tx).findProjectForUpdate(mandate.project.id);
      if (!project) throw notFound('Project tidak ditemukan.');
      if (project.status !== 'running') throw conflict('Project tidak sedang berjalan.');
      const open = await createBdRepository(tx).openCaseOfMandate(mandate.mandate.id);
      if (!open) throw conflict('Business case belum dimulai.');
      const row = await createBdRepository(tx).findCaseForUpdate(open.id);
      if (!row) throw notFound('Business case tidak ditemukan.');
      await action(tx, row, project);
    });
    worker?.wake();
    return detail(projectId);
  }

  function toCaseDto(row: PmBdCaseRow, settings: BdSettings): BdCaseDto {
    return {
      id: row.id,
      status: row.status,
      stage: row.stage,
      capitalVersion: row.capitalVersion,
      ...contentsOf(row),
      conclusionStale: row.conclusionStale,
      calc: calcOf(row, settings, true),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
    };
  }

  function toItem(
    mandate: BdMandateWithProject,
    row: PmBdCaseRow | undefined,
    settings: BdSettings,
    openDecisions: number,
    working: boolean,
  ): BdMandateItemDto {
    const calc = row ? calcOf(row, settings) : null;
    const normal = calc?.scenarios?.find((s) => s.scenario === 'normal') ?? null;
    const conclusion = row ? contentsOf(row).conclusion : null;
    return {
      mandate: toMandateDto(mandate.mandate),
      project: {
        id: mandate.project.id,
        title: mandate.project.title,
        goal: mandate.project.goal,
        status: mandate.project.status,
      },
      case: row
        ? {
            status: row.status,
            stage: row.stage,
            verdict:
              conclusion && !(row.status === 'review' && row.stage === 'conclusion')
                ? conclusion.verdict
                : null,
            paybackMonth: normal?.paybackMonth ?? null,
            totalCapital: normal?.totalCapital ?? null,
          }
        : null,
      openDecisions,
      working,
    };
  }

  async function detail(projectId: string): Promise<BdMandateDetailResponse> {
    const mandate = await requireMandate(projectId);
    const [cases, settings, tasks, active, counts, lastJob] = await Promise.all([
      bd.casesOf([mandate.mandate.id]),
      bd.settings(),
      pm.listTasks(projectId),
      pm.activeJobs(),
      bd.openDecisionCounts(),
      pm.lastJob(projectId, 'bd_stage'),
    ]);
    const row = caseOf(cases, mandate.mandate.id);
    const activeJob = active.find((job) => job.projectId === projectId && job.kind === 'bd_stage');
    const failed =
      !activeJob && row?.status === 'drafting' && lastJob?.status === 'failed' ? lastJob : null;
    return {
      ...toItem(mandate, row, settings, counts.get(projectId) ?? 0, activeJob !== undefined),
      caseDetail: row ? toCaseDto(row, settings) : null,
      activeJob: toActiveJobDto(activeJob),
      failure: failed
        ? {
            message: failed.errorMessage ?? 'Proses AI gagal.',
            at: (failed.finishedAt ?? failed.createdAt).toISOString(),
          }
        : null,
      prerequisites: mandatePrerequisites(tasks, mandate.mandate.id).map((task) => ({
        ref: task.ref,
        title: task.title,
        status: task.status,
        resolved: isResolvedTask(task),
      })),
      settings,
    };
  }

  /** The stage is approved (it was reviewed before, or the case is past it). */
  function isSettled(row: PmBdCaseRow, stage: BdStage): boolean {
    if (row.status === 'completed') return true;
    const current = BD_STAGES.indexOf(row.stage);
    return BD_STAGES.indexOf(stage) < current;
  }

  return {
    async list(): Promise<BdMandateItemDto[]> {
      const rows = await bd.listMandates();
      const [cases, settings, counts, active] = await Promise.all([
        bd.casesOf(rows.map((row) => row.mandate.id)),
        bd.settings(),
        bd.openDecisionCounts(),
        pm.activeJobs(),
      ]);
      const working = new Set(
        active.filter((job) => job.kind === 'bd_stage').map((job) => job.projectId),
      );
      return rows.map((row) =>
        toItem(
          row,
          caseOf(cases, row.mandate.id),
          settings,
          counts.get(row.project.id) ?? 0,
          working.has(row.project.id),
        ),
      );
    },

    detail,

    async approve(
      auth: AuthContext,
      projectId: string,
      stage: BdStage,
      edited: unknown,
    ): Promise<BdMandateDetailResponse> {
      const result = await withCase(projectId, async (tx, row) => {
        if (row.status !== 'review' || row.stage !== stage)
          throw conflict(`${BD_STAGE_LABELS[stage]} tidak sedang menunggu review.`);
        const txPm = createPmRepository(tx);
        const txBd = createBdRepository(tx);
        if (edited !== undefined)
          await txBd.updateCase(row.id, { [stage]: ownerContent(stage, edited) });
        await txPm.resolveDecision(row.id, 'approved', auth.user.id);
        const next = nextStage(stage);
        if (next) {
          await txBd.updateCase(row.id, { stage: next, status: 'drafting' });
          await queueJob(tx, { projectId, kind: 'bd_stage', requestedById: auth.user.id });
          return;
        }
        const fresh = (await txBd.findCaseForUpdate(row.id))!;
        await reportBdCase(tx, fresh, calcOf(fresh, await txBd.settings()));
        await advanceProject(tx, projectId, auth.user.id);
      });
      logger.info('BD stage approved', { projectId, stage, userId: auth.user.id });
      return result;
    },

    async revise(auth: AuthContext, projectId: string, note: string) {
      return withCase(projectId, async (tx, row) => {
        if (row.status !== 'review') throw conflict('Tidak ada tahap yang sedang direview.');
        await createPmRepository(tx).resolveDecision(row.id, 'revised', auth.user.id);
        await createBdRepository(tx).updateCase(row.id, { status: 'drafting' });
        await queueJob(tx, {
          projectId,
          kind: 'bd_stage',
          revisionNote: note,
          requestedById: auth.user.id,
        });
      });
    },

    /** Re-runs the stage whose AI job failed. */
    async retry(auth: AuthContext, projectId: string) {
      return withCase(projectId, async (tx, row) => {
        if (row.status !== 'drafting') throw conflict('Tidak ada proses AI yang gagal.');
        const last = await createPmRepository(tx).lastJob(projectId, 'bd_stage');
        if (last && (last.status === 'queued' || last.status === 'running'))
          throw conflict('AI sedang mengerjakan ini atau sudah ada di antrean.');
        await queueJob(tx, {
          projectId,
          kind: 'bd_stage',
          revisionNote: last?.revisionNote ?? null,
          requestedById: auth.user.id,
        });
      });
    },

    /** Changes the numbers of an approved stage; totals are recomputed at once. */
    async updateStage(
      auth: AuthContext,
      projectId: string,
      stage: (typeof BD_EDITABLE_STAGES)[number],
      content: unknown,
    ) {
      const result = await withCase(projectId, async (tx, row) => {
        if (row.status === 'cancelled') throw conflict('Business case dibatalkan.');
        if (!isSettled(row, stage))
          throw conflict(`${BD_STAGE_LABELS[stage]} belum disetujui; ubah lewat review tahapnya.`);
        const hasConclusion = contentsOf(row).conclusion !== null;
        await createBdRepository(tx).updateCase(row.id, {
          [stage]: ownerContent(stage, content),
          conclusionStale: hasConclusion,
        });
      });
      logger.info('BD stage numbers changed', { projectId, stage, userId: auth.user.id });
      return result;
    },

    async setCapitalVersion(auth: AuthContext, projectId: string, version: BdCapitalVersion) {
      return withCase(projectId, async (tx, row) => {
        if (row.capitalVersion === version) return;
        await createBdRepository(tx).updateCase(row.id, {
          capitalVersion: version,
          conclusionStale: contentsOf(row).conclusion !== null,
        });
      });
    },

    /** Numbers changed after the conclusion: the AI rewrites it (reviewed again). */
    async refreshConclusion(auth: AuthContext, projectId: string) {
      return withCase(projectId, async (tx, row) => {
        const conclusion = contentsOf(row).conclusion as BdConclusionContent | null;
        if (row.status !== 'completed' || !conclusion)
          throw conflict('Kesimpulan hanya bisa diperbarui setelah business case selesai.');
        await createBdRepository(tx).updateCase(row.id, {
          stage: 'conclusion',
          status: 'drafting',
        });
        await queueJob(tx, {
          projectId,
          kind: 'bd_stage',
          revisionNote: REFRESH_NOTE,
          requestedById: auth.user.id,
        });
      });
    },

    async settings(): Promise<BdSettings> {
      return bd.settings();
    },

    async setSettings(auth: AuthContext, settings: BdSettings): Promise<BdSettings> {
      if (settings.paybackPessimisticMaxMonths < settings.paybackNormalMaxMonths)
        throw fieldError(
          'paybackPessimisticMaxMonths',
          'Batas skenario pesimis harus sama atau lebih lama dari batas skenario normal.',
        );
      await bd.setSettings(settings, auth.user.id);
      logger.info('BD settings changed', { userId: auth.user.id });
      return bd.settings();
    },
  };
}
