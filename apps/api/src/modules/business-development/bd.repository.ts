import {
  and,
  asc,
  bdCases,
  bdSettings,
  desc,
  eq,
  isNull,
  lt,
  or,
  sql,
  type BdCaseRow,
  type DatabaseExecutor,
} from '@ai-preneur/database';
import { BD_DEFAULT_SETTINGS, type BdSettings } from '@ai-preneur/shared';

type CaseInsert = typeof bdCases.$inferInsert;
type CaseUpdate = Partial<Omit<CaseInsert, 'id' | 'createdAt'>>;

/** Data access of the Business Development module (its own tables only). */
export function createBdRepository(db: DatabaseExecutor) {
  return {
    async listCases(filter: { bankIdeaId?: string } = {}): Promise<BdCaseRow[]> {
      return db
        .select()
        .from(bdCases)
        .where(filter.bankIdeaId ? eq(bdCases.bankIdeaId, filter.bankIdeaId) : undefined)
        .orderBy(desc(bdCases.createdAt));
    },

    async findCase(id: string): Promise<BdCaseRow | undefined> {
      const [row] = await db.select().from(bdCases).where(eq(bdCases.id, id));
      return row;
    },

    async findCaseForUpdate(id: string): Promise<BdCaseRow | undefined> {
      const [row] = await db.select().from(bdCases).where(eq(bdCases.id, id)).for('update');
      return row;
    },

    async insertCase(values: CaseInsert): Promise<BdCaseRow> {
      const [row] = await db.insert(bdCases).values(values).returning();
      return row!;
    },

    async updateCase(id: string, values: CaseUpdate): Promise<BdCaseRow | undefined> {
      const [row] = await db.update(bdCases).set(values).where(eq(bdCases.id, id)).returning();
      return row;
    },

    async deleteCase(id: string): Promise<void> {
      await db.delete(bdCases).where(eq(bdCases.id, id));
    },

    /** Queued cases in queue order (for "posisi antrean"). */
    async queuedIds(): Promise<string[]> {
      const rows = await db
        .select({ id: bdCases.id })
        .from(bdCases)
        .where(eq(bdCases.status, 'queued'))
        .orderBy(asc(bdCases.queuedAt));
      return rows.map((row) => row.id);
    },

    // ---- Worker ----------------------------------------------------------------------

    /** Oldest queued case → running (the unique index allows one running case). */
    async claimNext(): Promise<BdCaseRow | null> {
      const [running] = await db
        .select({ id: bdCases.id })
        .from(bdCases)
        .where(eq(bdCases.status, 'running'))
        .limit(1);
      if (running) return null;
      const now = new Date();
      const rows = await db
        .update(bdCases)
        .set({
          status: 'running',
          startedAt: now,
          heartbeatAt: now,
          errorMessage: null,
          attempts: sql`${bdCases.attempts} + 1`,
        })
        .where(
          eq(
            bdCases.id,
            sql`(select id from ${bdCases} where ${bdCases.status} = 'queued' order by ${bdCases.queuedAt}, ${bdCases.id} limit 1 for update skip locked)`,
          ),
        )
        .returning();
      return rows[0] ?? null;
    },

    async heartbeat(id: string): Promise<void> {
      await db
        .update(bdCases)
        .set({ heartbeatAt: new Date() })
        .where(and(eq(bdCases.id, id), eq(bdCases.status, 'running')));
    },

    /** Running cases whose server stopped: back in the queue, or failed after the limit. */
    async recoverStale(before: Date, maxAttempts: number): Promise<void> {
      const stale = and(
        eq(bdCases.status, 'running'),
        or(isNull(bdCases.heartbeatAt), lt(bdCases.heartbeatAt, before)),
      );
      await db
        .update(bdCases)
        .set({
          status: 'failed',
          errorMessage: 'Proses AI terhenti (server dimulai ulang). Coba lagi.',
          finishedAt: new Date(),
        })
        .where(and(stale, sql`${bdCases.attempts} >= ${maxAttempts}`));
      await db
        .update(bdCases)
        .set({ status: 'queued' })
        .where(and(stale, sql`${bdCases.attempts} < ${maxAttempts}`));
    },

    // ---- Kriteria Proyeksi -----------------------------------------------------------

    async settings(): Promise<BdSettings> {
      const [row] = await db.select().from(bdSettings).where(eq(bdSettings.id, 1));
      if (!row) return BD_DEFAULT_SETTINGS;
      return {
        paybackNormalMaxMonths: row.paybackNormalMaxMonths,
        paybackPessimisticMaxMonths: row.paybackPessimisticMaxMonths,
        maxCapital: row.maxCapital,
        targetMonthlyProfit: row.targetMonthlyProfit,
        paused: row.paused,
        draftTimeoutMinutes: row.draftTimeoutMinutes,
      };
    },

    async setSettings(settings: BdSettings, userId: string): Promise<void> {
      const values = {
        paybackNormalMaxMonths: settings.paybackNormalMaxMonths,
        paybackPessimisticMaxMonths: settings.paybackPessimisticMaxMonths,
        maxCapital: settings.maxCapital === null ? null : Math.round(settings.maxCapital),
        targetMonthlyProfit:
          settings.targetMonthlyProfit === null ? null : Math.round(settings.targetMonthlyProfit),
        paused: settings.paused,
        draftTimeoutMinutes: settings.draftTimeoutMinutes,
        updatedById: userId,
      };
      await db
        .insert(bdSettings)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: bdSettings.id, set: values });
    },
  };
}

export type BdRepository = ReturnType<typeof createBdRepository>;
