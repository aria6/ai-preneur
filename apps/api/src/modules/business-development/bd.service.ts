import type { BdCaseRow, Database, DatabaseExecutor } from '@ai-preneur/database';
import {
  BD_STAGE_SCHEMAS,
  criteriaOf,
  type BdCapitalContent,
  type BdCaseItemDto,
  type BdCaseResponse,
  type BdCriteria,
  type BdEditableStage,
  type BdModelContent,
  type BdPricingContent,
  type BdProjectionContent,
  type BdSettings,
  type CreateBdCaseRequest,
} from '@ai-preneur/shared';
import type { z } from 'zod';

import { conflict, fieldError, notFound } from '../../core/errors.js';
import type { Logger } from '../../core/logger.js';
import { parseInput } from '../../core/validation.js';
import type { BankIdeaLookup } from '../bank-idea/index.js';
import type { AuthContext } from '../iam/index.js';
import { splitUnit } from './ai/bd-prompts.js';
import { contentsOf, draftOf, toCaseDto, toItemDto } from './bd.mappers.js';
import { createBdRepository } from './bd.repository.js';
import type { BdWorker } from './bd.worker.js';

export type BdService = ReturnType<typeof createBdService>;

const REFRESH_NOTE =
  'Owner mengubah asumsi angka atau Kriteria Proyeksi setelah kesimpulan ditulis. Tulis ulang kesimpulan dan risiko sesuai angka dan kriteria terbaru di <angka>.';

/** The pessimistic payback limit cannot be stricter than the normal one. */
function checkCriteria(criteria: BdCriteria, path = ''): void {
  if (criteria.paybackPessimisticMaxMonths < criteria.paybackNormalMaxMonths)
    throw fieldError(
      `${path}paybackPessimisticMaxMonths`,
      'Batas skenario pesimis harus sama atau lebih lama dari batas skenario normal.',
    );
}

/** Validates the owner's version of a section; refs are renumbered like the AI's. */
function ownerContent(stage: BdEditableStage, content: unknown) {
  const parsed: unknown = parseInput(BD_STAGE_SCHEMAS[stage] as z.ZodType<unknown>, content);
  if (stage === 'model') {
    // Empty points added in the editor and never filled are dropped.
    const model = parsed as BdModelContent;
    const filled = (items: string[]) => items.filter((item) => item.trim() !== '');
    return {
      ...model,
      channels: filled(model.channels),
      revenueStreams: filled(model.revenueStreams),
      partners: filled(model.partners),
      keyActivities: filled(model.keyActivities),
      keyResources: filled(model.keyResources),
      customerRelationships: filled(model.customerRelationships),
      keyRisks: filled(model.keyRisks),
      assumptions: filled(model.assumptions),
    };
  }
  if (stage === 'capital') {
    const capital = parsed as BdCapitalContent;
    return { ...capital, items: capital.items.map((item, i) => ({ ...item, ref: `C${i + 1}` })) };
  }
  if (stage === 'projection') {
    const projection = parsed as BdProjectionContent;
    return { ...projection, ...splitUnit(projection.unitLabel, projection.unitNote) };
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

/** The AI is not working on it: the owner may change it. */
const isSettled = (row: BdCaseRow) => row.status === 'review' || row.status === 'completed';

/**
 * BD Manager AIgent "Cek Proyeksi": start a case (Bank Idea idea or manual), review it once
 * at the end, edit numbers (recomputed at once), ask for a revision, approve.
 */
export function createBdService(deps: {
  db: Database;
  logger: Logger;
  ideas: Pick<BankIdeaLookup, 'find'>;
  worker: Pick<BdWorker, 'wake' | 'cancel'> | null;
}) {
  const { db, logger, ideas, worker } = deps;
  const repo = createBdRepository(db);

  async function response(row: BdCaseRow): Promise<BdCaseResponse> {
    const [settings, queued] = await Promise.all([repo.settings(), repo.queuedIds()]);
    const index = queued.indexOf(row.id);
    return { case: toCaseDto(row, settings, index >= 0 ? index : null), settings };
  }

  async function get(id: string): Promise<BdCaseResponse> {
    const row = await repo.findCase(id);
    if (!row) throw notFound('Cek Proyeksi tidak ditemukan.');
    return response(row);
  }

  /** Runs `action` on the locked case and returns the fresh detail. */
  async function mutate(
    id: string,
    action: (tx: DatabaseExecutor, row: BdCaseRow) => Promise<void>,
  ): Promise<BdCaseResponse> {
    await db.transaction(async (tx) => {
      const row = await createBdRepository(tx).findCaseForUpdate(id);
      if (!row) throw notFound('Cek Proyeksi tidak ditemukan.');
      await action(tx, row);
    });
    worker?.wake();
    return get(id);
  }

  /** Back in the AI queue (last in line). */
  const requeue = (
    tx: DatabaseExecutor,
    id: string,
    values: { phase: 'draft' | 'conclusion'; revisionNote: string | null },
  ) =>
    createBdRepository(tx).updateCase(id, {
      ...values,
      status: 'queued',
      queuedAt: new Date(),
      attempts: 0,
      errorMessage: null,
      approvedAt: null,
    });

  return {
    async list(filter: { bankIdeaId?: string }): Promise<BdCaseItemDto[]> {
      const [rows, settings] = await Promise.all([repo.listCases(filter), repo.settings()]);
      return rows.map((row) => toItemDto(row, settings));
    },

    get,

    async create(auth: AuthContext, input: CreateBdCaseRequest): Promise<BdCaseResponse> {
      let values: {
        title: string;
        description: string;
        source: 'bank_idea' | 'manual';
        bankIdeaId: string | null;
      };
      if ('bankIdeaId' in input) {
        const idea = await ideas.find(input.bankIdeaId);
        if (!idea) throw notFound('Ide Bank Idea tidak ditemukan.');
        values = {
          title: idea.title,
          description: idea.summary,
          source: 'bank_idea',
          bankIdeaId: idea.id,
        };
      } else {
        values = {
          title: input.title,
          description: input.description,
          source: 'manual',
          bankIdeaId: null,
        };
      }
      if (input.criteria) checkCriteria(input.criteria, 'criteria.');
      const row = await repo.insertCase({
        ...values,
        notes: input.notes ?? '',
        criteria: input.criteria ?? criteriaOf(await repo.settings()),
        createdById: auth.user.id,
      });
      logger.info('BD case created', { caseId: row.id, source: row.source, userId: auth.user.id });
      worker?.wake();
      return response(row);
    },

    /** Owner's edit of a section: numbers recomputed, the conclusion becomes stale. */
    async updateSection(auth: AuthContext, id: string, stage: BdEditableStage, content: unknown) {
      return mutate(id, async (tx, row) => {
        if (!isSettled(row)) throw conflict('Tunggu sampai AI selesai menyusun.');
        await createBdRepository(tx).updateCase(id, {
          [stage]: ownerContent(stage, content),
          conclusionStale: contentsOf(row).conclusion !== null,
          status: 'review',
          approvedAt: null,
        });
        logger.info('BD section changed', { caseId: id, stage, userId: auth.user.id });
      });
    },

    /** This case's Kriteria Proyeksi: checks recomputed, the conclusion becomes stale. */
    async updateCriteria(auth: AuthContext, id: string, criteria: BdCriteria) {
      checkCriteria(criteria, 'criteria.');
      return mutate(id, async (tx, row) => {
        if (!isSettled(row) && row.status !== 'failed')
          throw conflict('Tunggu sampai AI selesai menyusun.');
        const concluded = contentsOf(row).conclusion !== null;
        await createBdRepository(tx).updateCase(id, {
          criteria,
          conclusionStale: concluded,
          ...(row.status === 'completed' ? { status: 'review' as const, approvedAt: null } : {}),
        });
        logger.info('BD criteria changed', { caseId: id, userId: auth.user.id });
      });
    },

    /** The AI redoes the whole draft (and conclusion) following the owner's note. */
    async revise(auth: AuthContext, id: string, note: string) {
      return mutate(id, async (tx, row) => {
        if (!isSettled(row) && row.status !== 'failed')
          throw conflict('AI sedang mengerjakan Cek Proyeksi ini.');
        await requeue(tx, id, { phase: 'draft', revisionNote: note });
        logger.info('BD revision requested', { caseId: id, userId: auth.user.id });
      });
    },

    /** Numbers changed: the AI rewrites only the conclusion. */
    async refreshConclusion(auth: AuthContext, id: string) {
      return mutate(id, async (tx, row) => {
        if (!isSettled(row) || !draftOf(row))
          throw conflict('Kesimpulan hanya bisa diperbarui setelah draf selesai.');
        await requeue(tx, id, { phase: 'conclusion', revisionNote: REFRESH_NOTE });
      });
    },

    /** Re-runs a failed job from where it stopped. */
    async retry(auth: AuthContext, id: string) {
      return mutate(id, async (tx, row) => {
        if (row.status !== 'failed') throw conflict('Tidak ada proses AI yang gagal.');
        await requeue(tx, id, {
          phase: draftOf(row) ? row.phase : 'draft',
          revisionNote: row.revisionNote,
        });
      });
    },

    async approve(auth: AuthContext, id: string) {
      return mutate(id, async (tx, row) => {
        if (row.status !== 'review' || !contentsOf(row).conclusion)
          throw conflict('Belum ada hasil yang menunggu persetujuan.');
        if (row.conclusionStale)
          throw conflict('Angka berubah sejak kesimpulan ditulis. Perbarui kesimpulan dulu.');
        await createBdRepository(tx).updateCase(id, {
          status: 'completed',
          approvedAt: new Date(),
        });
        logger.info('BD case approved', { caseId: id, userId: auth.user.id });
      });
    },

    async remove(auth: AuthContext, id: string): Promise<void> {
      const row = await repo.findCase(id);
      if (!row) throw notFound('Cek Proyeksi tidak ditemukan.');
      if (row.status === 'running') worker?.cancel(id);
      await repo.deleteCase(id);
      logger.info('BD case deleted', { caseId: id, userId: auth.user.id });
    },

    async settings(): Promise<BdSettings> {
      return repo.settings();
    },

    async setSettings(auth: AuthContext, settings: BdSettings): Promise<BdSettings> {
      checkCriteria(settings);
      await repo.setSettings(settings, auth.user.id);
      logger.info('BD settings changed', { userId: auth.user.id });
      return repo.settings();
    },
  };
}
