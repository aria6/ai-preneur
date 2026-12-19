import {
  and,
  desc,
  eq,
  inArray,
  ne,
  pmBdCases,
  pmBdSettings,
  pmDecisions,
  pmMandates,
  pmProjects,
  sql,
  type DatabaseExecutor,
  type PmBdCaseRow,
  type PmMandateRow,
  type PmProjectRow,
} from '@ai-preneur/database';
import { BD_DEFAULT_SETTINGS, type BdSettings } from '@ai-preneur/shared';

type CaseInsert = typeof pmBdCases.$inferInsert;
type CaseUpdate = Partial<Omit<CaseInsert, 'id' | 'projectId' | 'mandateId' | 'createdAt'>>;

export interface BdMandateWithProject {
  mandate: PmMandateRow;
  project: PmProjectRow;
}

/** BD Manager AIgent tables (owned by the project-manager module). */
export function createBdRepository(db: DatabaseExecutor) {
  return {
    async listMandates(): Promise<BdMandateWithProject[]> {
      return db
        .select({ mandate: pmMandates, project: pmProjects })
        .from(pmMandates)
        .innerJoin(pmProjects, eq(pmProjects.id, pmMandates.projectId))
        .where(eq(pmMandates.department, 'business_development'))
        .orderBy(desc(pmMandates.createdAt));
    },

    /** The project's business development mandate (one per project and department). */
    async findMandateOfProject(projectId: string): Promise<BdMandateWithProject | undefined> {
      const [row] = await db
        .select({ mandate: pmMandates, project: pmProjects })
        .from(pmMandates)
        .innerJoin(pmProjects, eq(pmProjects.id, pmMandates.projectId))
        .where(
          and(
            eq(pmMandates.projectId, projectId),
            eq(pmMandates.department, 'business_development'),
          ),
        );
      return row;
    },

    /** Cases of these mandates, newest first. */
    async casesOf(mandateIds: string[]): Promise<PmBdCaseRow[]> {
      if (mandateIds.length === 0) return [];
      return db
        .select()
        .from(pmBdCases)
        .where(inArray(pmBdCases.mandateId, mandateIds))
        .orderBy(desc(pmBdCases.createdAt));
    },

    async openCaseOfMandate(mandateId: string): Promise<PmBdCaseRow | undefined> {
      const [row] = await db
        .select()
        .from(pmBdCases)
        .where(and(eq(pmBdCases.mandateId, mandateId), ne(pmBdCases.status, 'cancelled')))
        .limit(1);
      return row;
    },

    async openCaseOfProject(projectId: string): Promise<PmBdCaseRow | undefined> {
      const [row] = await db
        .select()
        .from(pmBdCases)
        .where(and(eq(pmBdCases.projectId, projectId), ne(pmBdCases.status, 'cancelled')))
        .limit(1);
      return row;
    },

    async findCaseForUpdate(id: string): Promise<PmBdCaseRow | undefined> {
      const [row] = await db.select().from(pmBdCases).where(eq(pmBdCases.id, id)).for('update');
      return row;
    },

    async insertCase(values: CaseInsert): Promise<PmBdCaseRow> {
      const [row] = await db.insert(pmBdCases).values(values).returning();
      return row!;
    },

    async updateCase(id: string, values: CaseUpdate): Promise<void> {
      await db.update(pmBdCases).set(values).where(eq(pmBdCases.id, id));
    },

    /** Open BD decisions per project (Inbox items of the department). */
    async openDecisionCounts(): Promise<Map<string, number>> {
      const rows = await db
        .select({ projectId: pmDecisions.projectId, count: sql<number>`count(*)::int` })
        .from(pmDecisions)
        .where(and(eq(pmDecisions.status, 'open'), eq(pmDecisions.kind, 'bd_stage_review')))
        .groupBy(pmDecisions.projectId);
      return new Map(rows.map((row) => [row.projectId, row.count]));
    },

    // ---- Kriteria Proyeksi -----------------------------------------------------------

    async settings(): Promise<BdSettings> {
      const [row] = await db.select().from(pmBdSettings).where(eq(pmBdSettings.id, 1));
      if (!row) return BD_DEFAULT_SETTINGS;
      return {
        paybackNormalMaxMonths: row.paybackNormalMaxMonths,
        paybackPessimisticMaxMonths: row.paybackPessimisticMaxMonths,
        maxCapital: row.maxCapital,
        targetMonthlyProfit: row.targetMonthlyProfit,
      };
    },

    async setSettings(settings: BdSettings, userId: string): Promise<void> {
      const values = {
        paybackNormalMaxMonths: settings.paybackNormalMaxMonths,
        paybackPessimisticMaxMonths: settings.paybackPessimisticMaxMonths,
        maxCapital: settings.maxCapital === null ? null : Math.round(settings.maxCapital),
        targetMonthlyProfit:
          settings.targetMonthlyProfit === null ? null : Math.round(settings.targetMonthlyProfit),
        updatedById: userId,
      };
      await db
        .insert(pmBdSettings)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: pmBdSettings.id, set: values });
    },
  };
}
