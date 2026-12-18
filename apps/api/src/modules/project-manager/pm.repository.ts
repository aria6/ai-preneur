import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  pmAiJobs,
  pmDecisions,
  pmDocuments,
  pmMandates,
  pmProjects,
  pmSmContents,
  pmTasks,
  sql,
  type DatabaseExecutor,
  type PmAiJobRow,
  type PmDecisionRow,
  type PmDocumentRow,
  type PmMandateRow,
  type PmProjectRow,
  type PmTaskRow,
} from '@ai-preneur/database';

type ProjectInsert = typeof pmProjects.$inferInsert;
type ProjectUpdate = Partial<Omit<ProjectInsert, 'id' | 'createdAt'>>;
type DocumentInsert = typeof pmDocuments.$inferInsert;
type MandateInsert = typeof pmMandates.$inferInsert;
type TaskInsert = typeof pmTasks.$inferInsert;
type TaskUpdate = Partial<Omit<TaskInsert, 'id' | 'projectId' | 'createdAt'>>;
type JobInsert = typeof pmAiJobs.$inferInsert;

export type PmDocumentKind = PmDocumentRow['kind'];

const ACTIVE_JOB = ['queued', 'running'] as const;

/** A queued/running job with its 1-based place in the PM HQ queue (running = 1). */
export interface ActiveJob {
  id: string;
  projectId: string;
  kind: PmAiJobRow['kind'];
  taskId: string | null;
  status: 'queued' | 'running';
  queuePosition: number;
  startedAt: Date | null;
  /** What a running job is doing right now (set while it works), and for which content. */
  progress: string | null;
  contentId: string | null;
}

export interface DecisionWithProject extends PmDecisionRow {
  projectTitle: string;
  projectStatus: PmProjectRow['status'];
  /** Scheduled publish time of the content a social content decision is about. */
  dueAt: Date | null;
}

export function createPmRepository(db: DatabaseExecutor) {
  return {
    // ---- Projects ----

    async insertProject(values: ProjectInsert): Promise<PmProjectRow> {
      const [row] = await db.insert(pmProjects).values(values).returning();
      return row!;
    },

    async findProject(id: string): Promise<PmProjectRow | undefined> {
      const [row] = await db.select().from(pmProjects).where(eq(pmProjects.id, id)).limit(1);
      return row;
    },

    /** Locks the project row for the rest of the transaction (serializes its workflow). */
    async findProjectForUpdate(id: string): Promise<PmProjectRow | undefined> {
      const [row] = await db
        .select()
        .from(pmProjects)
        .where(eq(pmProjects.id, id))
        .limit(1)
        .for('update');
      return row;
    },

    async listProjects(
      filter: 'active' | 'archived',
      bankIdeaId?: string,
    ): Promise<PmProjectRow[]> {
      return db
        .select()
        .from(pmProjects)
        .where(
          and(
            filter === 'archived'
              ? isNotNull(pmProjects.archivedAt)
              : isNull(pmProjects.archivedAt),
            bankIdeaId ? eq(pmProjects.bankIdeaId, bankIdeaId) : undefined,
          ),
        )
        .orderBy(desc(pmProjects.createdAt), desc(pmProjects.id));
    },

    async updateProject(id: string, values: ProjectUpdate): Promise<void> {
      await db.update(pmProjects).set(values).where(eq(pmProjects.id, id));
    },

    async deleteProject(id: string): Promise<void> {
      await db.delete(pmProjects).where(eq(pmProjects.id, id));
    },

    /** Number of projects (archived included) per followed-up Bank Idea. */
    async ideaLinks(): Promise<{ bankIdeaId: string; projects: number }[]> {
      const rows = await db
        .select({ bankIdeaId: pmProjects.bankIdeaId, projects: count() })
        .from(pmProjects)
        .where(isNotNull(pmProjects.bankIdeaId))
        .groupBy(pmProjects.bankIdeaId);
      return rows.map((row) => ({ bankIdeaId: row.bankIdeaId!, projects: row.projects }));
    },

    async openDecisionCounts(): Promise<Map<string, number>> {
      const rows = await db
        .select({ projectId: pmDecisions.projectId, open: count() })
        .from(pmDecisions)
        .where(eq(pmDecisions.status, 'open'))
        .groupBy(pmDecisions.projectId);
      return new Map(rows.map((row) => [row.projectId, row.open]));
    },

    /** Tasks per project: total (not cancelled) and done. */
    async taskCounts(): Promise<Map<string, { total: number; done: number }>> {
      const rows = await db
        .select({
          projectId: pmTasks.projectId,
          total: count(),
          done: sql<number>`count(*) filter (where ${pmTasks.status} = 'done')`.mapWith(Number),
        })
        .from(pmTasks)
        .where(ne(pmTasks.status, 'cancelled'))
        .groupBy(pmTasks.projectId);
      return new Map(rows.map((row) => [row.projectId, { total: row.total, done: row.done }]));
    },

    // ---- Documents (charter, delegation plan, report) ----

    async listDocuments(projectId: string): Promise<PmDocumentRow[]> {
      return db
        .select()
        .from(pmDocuments)
        .where(eq(pmDocuments.projectId, projectId))
        .orderBy(desc(pmDocuments.version));
    },

    async findPendingDocument(
      projectId: string,
      kind: PmDocumentKind,
    ): Promise<PmDocumentRow | undefined> {
      const [row] = await db
        .select()
        .from(pmDocuments)
        .where(
          and(
            eq(pmDocuments.projectId, projectId),
            eq(pmDocuments.kind, kind),
            eq(pmDocuments.status, 'pending'),
          ),
        )
        .orderBy(desc(pmDocuments.version))
        .limit(1);
      return row;
    },

    async findApprovedDocument(
      projectId: string,
      kind: PmDocumentKind,
    ): Promise<PmDocumentRow | undefined> {
      const [row] = await db
        .select()
        .from(pmDocuments)
        .where(
          and(
            eq(pmDocuments.projectId, projectId),
            eq(pmDocuments.kind, kind),
            eq(pmDocuments.status, 'approved'),
          ),
        )
        .orderBy(desc(pmDocuments.version))
        .limit(1);
      return row;
    },

    /** The newest version of a kind, whatever its status (base for a revision). */
    async latestDocument(
      projectId: string,
      kind: PmDocumentKind,
    ): Promise<PmDocumentRow | undefined> {
      const [row] = await db
        .select()
        .from(pmDocuments)
        .where(and(eq(pmDocuments.projectId, projectId), eq(pmDocuments.kind, kind)))
        .orderBy(desc(pmDocuments.version))
        .limit(1);
      return row;
    },

    async insertDocument(
      values: Omit<DocumentInsert, 'version'> & { kind: PmDocumentKind; projectId: string },
    ): Promise<PmDocumentRow> {
      const [last] = await db
        .select({ version: sql<number>`coalesce(max(${pmDocuments.version}), 0)`.mapWith(Number) })
        .from(pmDocuments)
        .where(and(eq(pmDocuments.projectId, values.projectId), eq(pmDocuments.kind, values.kind)));
      const [row] = await db
        .insert(pmDocuments)
        .values({ ...values, version: (last?.version ?? 0) + 1 })
        .returning();
      return row!;
    },

    async setDocumentStatus(
      id: string,
      status: 'approved' | 'superseded',
      decidedAt: Date = new Date(),
    ): Promise<void> {
      await db.update(pmDocuments).set({ status, decidedAt }).where(eq(pmDocuments.id, id));
    },

    /** Pending versions of a kind become superseded (a newer one replaces them). */
    async supersedePending(projectId: string, kind: PmDocumentKind): Promise<void> {
      await db
        .update(pmDocuments)
        .set({ status: 'superseded', decidedAt: new Date() })
        .where(
          and(
            eq(pmDocuments.projectId, projectId),
            eq(pmDocuments.kind, kind),
            eq(pmDocuments.status, 'pending'),
          ),
        );
    },

    // ---- Mandates & tasks ----

    async insertMandates(values: MandateInsert[]): Promise<PmMandateRow[]> {
      if (values.length === 0) return [];
      return db.insert(pmMandates).values(values).returning();
    },

    async listMandates(projectId: string): Promise<PmMandateRow[]> {
      return db
        .select()
        .from(pmMandates)
        .where(eq(pmMandates.projectId, projectId))
        .orderBy(asc(pmMandates.createdAt));
    },

    async updateMandate(
      id: string,
      values: Partial<Omit<MandateInsert, 'id' | 'projectId' | 'createdAt'>>,
    ): Promise<void> {
      await db.update(pmMandates).set(values).where(eq(pmMandates.id, id));
    },

    async insertTasks(values: TaskInsert[]): Promise<void> {
      if (values.length > 0) await db.insert(pmTasks).values(values);
    },

    async listTasks(projectId: string): Promise<PmTaskRow[]> {
      return db
        .select()
        .from(pmTasks)
        .where(eq(pmTasks.projectId, projectId))
        .orderBy(asc(pmTasks.sortOrder));
    },

    async findTaskForUpdate(id: string): Promise<PmTaskRow | undefined> {
      const [row] = await db
        .select()
        .from(pmTasks)
        .where(eq(pmTasks.id, id))
        .limit(1)
        .for('update');
      return row;
    },

    async findTask(id: string): Promise<PmTaskRow | undefined> {
      const [row] = await db.select().from(pmTasks).where(eq(pmTasks.id, id)).limit(1);
      return row;
    },

    async updateTask(id: string, values: TaskUpdate): Promise<void> {
      await db.update(pmTasks).set(values).where(eq(pmTasks.id, id));
    },

    async cancelOpenTasks(projectId: string): Promise<void> {
      await db
        .update(pmTasks)
        .set({ status: 'cancelled' })
        .where(
          and(
            eq(pmTasks.projectId, projectId),
            inArray(pmTasks.status, ['todo', 'queued', 'running', 'review', 'failed']),
          ),
        );
    },

    // ---- Decisions ----

    async insertDecision(values: {
      projectId: string;
      kind: PmDecisionRow['kind'];
      refId: string;
      title: string;
    }): Promise<void> {
      await db.insert(pmDecisions).values(values);
    },

    /** Resolves the open decision about `refId`, if any. */
    async resolveDecision(
      refId: string,
      resolution: 'approved' | 'revised' | 'cancelled',
      userId: string | null,
    ): Promise<void> {
      await db
        .update(pmDecisions)
        .set({ status: 'resolved', resolution, resolvedById: userId, resolvedAt: new Date() })
        .where(and(eq(pmDecisions.refId, refId), eq(pmDecisions.status, 'open')));
    },

    async resolveProjectDecisions(
      projectId: string,
      kinds: PmDecisionRow['kind'][] | null,
      userId: string | null,
    ): Promise<void> {
      await db
        .update(pmDecisions)
        .set({
          status: 'resolved',
          resolution: 'cancelled',
          resolvedById: userId,
          resolvedAt: new Date(),
        })
        .where(
          and(
            eq(pmDecisions.projectId, projectId),
            eq(pmDecisions.status, 'open'),
            kinds ? inArray(pmDecisions.kind, kinds) : undefined,
          ),
        );
    },

    async listDecisions(filter: {
      status?: 'open' | 'resolved';
      projectId?: string;
      limit?: number;
    }): Promise<DecisionWithProject[]> {
      const rows = await db
        .select({
          decision: pmDecisions,
          projectTitle: pmProjects.title,
          projectStatus: pmProjects.status,
          dueAt: pmSmContents.scheduledAt,
        })
        .from(pmDecisions)
        .innerJoin(pmProjects, eq(pmProjects.id, pmDecisions.projectId))
        .leftJoin(
          pmSmContents,
          and(
            eq(pmSmContents.id, pmDecisions.refId),
            inArray(pmDecisions.kind, ['sm_content_review', 'sm_content_issue']),
          ),
        )
        .where(
          and(
            filter.status ? eq(pmDecisions.status, filter.status) : undefined,
            filter.projectId ? eq(pmDecisions.projectId, filter.projectId) : undefined,
          ),
        )
        .orderBy(
          filter.status === 'resolved' ? desc(pmDecisions.resolvedAt) : asc(pmDecisions.createdAt),
          asc(pmDecisions.id),
        )
        .limit(filter.limit ?? 200);
      return rows.map((row) => ({
        ...row.decision,
        projectTitle: row.projectTitle,
        projectStatus: row.projectStatus,
        dueAt: row.dueAt,
      }));
    },

    async countOpenDecisions(): Promise<number> {
      const [row] = await db
        .select({ open: count() })
        .from(pmDecisions)
        .where(eq(pmDecisions.status, 'open'));
      return row?.open ?? 0;
    },

    // ---- AI jobs ----

    async insertJob(values: JobInsert): Promise<PmAiJobRow> {
      const [row] = await db.insert(pmAiJobs).values(values).returning();
      return row!;
    },

    async findJob(id: string): Promise<PmAiJobRow | undefined> {
      const [row] = await db.select().from(pmAiJobs).where(eq(pmAiJobs.id, id)).limit(1);
      return row;
    },

    async listJobs(projectId: string, limit = 30): Promise<PmAiJobRow[]> {
      return db
        .select()
        .from(pmAiJobs)
        .where(eq(pmAiJobs.projectId, projectId))
        .orderBy(desc(pmAiJobs.createdAt), desc(pmAiJobs.id))
        .limit(limit);
    },

    async lastJob(projectId: string, kind: PmAiJobRow['kind']): Promise<PmAiJobRow | undefined> {
      const [row] = await db
        .select()
        .from(pmAiJobs)
        .where(and(eq(pmAiJobs.projectId, projectId), eq(pmAiJobs.kind, kind)))
        .orderBy(desc(pmAiJobs.createdAt), desc(pmAiJobs.id))
        .limit(1);
      return row;
    },

    async lastTaskJob(taskId: string): Promise<PmAiJobRow | undefined> {
      const [row] = await db
        .select()
        .from(pmAiJobs)
        .where(eq(pmAiJobs.taskId, taskId))
        .orderBy(desc(pmAiJobs.createdAt), desc(pmAiJobs.id))
        .limit(1);
      return row;
    },

    /** All queued/running jobs (platform-wide), running first, then oldest first. */
    async activeJobs(): Promise<ActiveJob[]> {
      const rows = await db
        .select({
          id: pmAiJobs.id,
          projectId: pmAiJobs.projectId,
          kind: pmAiJobs.kind,
          taskId: pmAiJobs.taskId,
          status: pmAiJobs.status,
          startedAt: pmAiJobs.startedAt,
          meta: pmAiJobs.meta,
        })
        .from(pmAiJobs)
        .where(inArray(pmAiJobs.status, [...ACTIVE_JOB]))
        .orderBy(
          sql`case when ${pmAiJobs.status} = 'running' then 0 else 1 end`,
          asc(pmAiJobs.createdAt),
          asc(pmAiJobs.id),
        );
      return rows.map(({ meta, ...row }, index) => {
        const live = (meta ?? {}) as { progress?: unknown; contentId?: unknown };
        const running = row.status === 'running';
        return {
          ...row,
          status: row.status as 'queued' | 'running',
          queuePosition: index + 1,
          progress: running && typeof live.progress === 'string' ? live.progress : null,
          contentId: running && typeof live.contentId === 'string' ? live.contentId : null,
        };
      });
    },

    /** Queued jobs of a project (or one task) become cancelled; returns the running one, if any. */
    async cancelQueuedJobs(projectId: string, taskId?: string): Promise<PmAiJobRow | undefined> {
      const scope = and(
        eq(pmAiJobs.projectId, projectId),
        taskId ? eq(pmAiJobs.taskId, taskId) : undefined,
      );
      await db
        .update(pmAiJobs)
        .set({ status: 'cancelled', finishedAt: new Date() })
        .where(and(scope, eq(pmAiJobs.status, 'queued')));
      const [running] = await db
        .select()
        .from(pmAiJobs)
        .where(and(scope, eq(pmAiJobs.status, 'running')))
        .limit(1);
      return running;
    },

    /** Queued jobs of one kind become cancelled; returns the running one of that kind, if any. */
    async cancelJobsOfKind(
      projectId: string,
      kind: PmAiJobRow['kind'],
    ): Promise<PmAiJobRow | undefined> {
      const scope = and(eq(pmAiJobs.projectId, projectId), eq(pmAiJobs.kind, kind));
      await db
        .update(pmAiJobs)
        .set({ status: 'cancelled', finishedAt: new Date() })
        .where(and(scope, eq(pmAiJobs.status, 'queued')));
      const [running] = await db
        .select()
        .from(pmAiJobs)
        .where(and(scope, eq(pmAiJobs.status, 'running')))
        .limit(1);
      return running;
    },

    async claimNext(): Promise<PmAiJobRow | null> {
      const [running] = await db
        .select({ id: pmAiJobs.id })
        .from(pmAiJobs)
        .where(eq(pmAiJobs.status, 'running'))
        .limit(1);
      if (running) return null;

      const now = new Date();
      const rows = await db
        .update(pmAiJobs)
        .set({
          status: 'running',
          startedAt: now,
          heartbeatAt: now,
          attempts: sql`${pmAiJobs.attempts} + 1`,
        })
        .where(
          eq(
            pmAiJobs.id,
            sql`(select id from ${pmAiJobs} where ${pmAiJobs.status} = 'queued' order by ${pmAiJobs.createdAt}, ${pmAiJobs.id} limit 1 for update skip locked)`,
          ),
        )
        .returning();
      return rows[0] ?? null;
    },

    /** A running job tells what it is doing (shown in the UI); replaced by finishJob's meta. */
    async setJobProgress(id: string, progress: string, contentId: string | null): Promise<void> {
      await db
        .update(pmAiJobs)
        .set({ meta: { progress, contentId } })
        .where(and(eq(pmAiJobs.id, id), eq(pmAiJobs.status, 'running')));
    },

    async heartbeat(id: string): Promise<void> {
      await db
        .update(pmAiJobs)
        .set({ heartbeatAt: new Date() })
        .where(and(eq(pmAiJobs.id, id), eq(pmAiJobs.status, 'running')));
    },

    /** Running → final status. False when the job was no longer running. */
    async finishJob(
      id: string,
      status: 'succeeded' | 'failed' | 'cancelled',
      values: {
        errorMessage?: string | null;
        durationMs: number | null;
        meta?: Record<string, unknown> | null;
      },
    ): Promise<boolean> {
      const rows = await db
        .update(pmAiJobs)
        .set({
          status,
          errorMessage: values.errorMessage?.slice(0, 1000) ?? null,
          durationMs: values.durationMs,
          meta: values.meta ?? null,
          finishedAt: new Date(),
        })
        .where(and(eq(pmAiJobs.id, id), eq(pmAiJobs.status, 'running')))
        .returning({ id: pmAiJobs.id });
      return rows.length > 0;
    },

    /** Interrupted by a shutdown: back to the queue without counting the attempt. */
    async requeue(id: string): Promise<void> {
      await db
        .update(pmAiJobs)
        .set({
          status: 'queued',
          startedAt: null,
          heartbeatAt: null,
          attempts: sql`greatest(${pmAiJobs.attempts} - 1, 0)`,
        })
        .where(and(eq(pmAiJobs.id, id), eq(pmAiJobs.status, 'running')));
    },

    /**
     * Jobs left "running" by a server that died: re-queued, or failed after
     * `maxAttempts` claims. Returns the jobs that were failed (their task needs updating).
     */
    async recoverStale(staleBefore: Date, maxAttempts: number): Promise<PmAiJobRow[]> {
      const stale = await db
        .select()
        .from(pmAiJobs)
        .where(and(eq(pmAiJobs.status, 'running'), lt(pmAiJobs.heartbeatAt, staleBefore)));
      const failed: PmAiJobRow[] = [];
      for (const job of stale) {
        if (job.attempts >= maxAttempts) {
          await db
            .update(pmAiJobs)
            .set({
              status: 'failed',
              errorMessage: 'Proses AI terhenti berulang kali (server berhenti saat berjalan).',
              finishedAt: new Date(),
            })
            .where(eq(pmAiJobs.id, job.id));
          failed.push(job);
        } else {
          await db
            .update(pmAiJobs)
            .set({ status: 'queued', startedAt: null, heartbeatAt: null })
            .where(eq(pmAiJobs.id, job.id));
        }
      }
      return failed;
    },
  };
}

export type PmRepository = ReturnType<typeof createPmRepository>;
