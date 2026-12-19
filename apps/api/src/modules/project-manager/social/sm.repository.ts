import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  pmDecisions,
  pmMandates,
  pmMediaSettings,
  pmProjects,
  pmSmCampaigns,
  pmSmContents,
  pmSmRenders,
  sql,
  type DatabaseExecutor,
  type PmMandateRow,
  type PmProjectRow,
  type PmSmCampaignRow,
  type PmSmContentRow,
  type PmSmRenderRow,
} from '@ai-preneur/database';

type CampaignInsert = typeof pmSmCampaigns.$inferInsert;
type CampaignUpdate = Partial<Omit<CampaignInsert, 'id' | 'projectId' | 'mandateId' | 'createdAt'>>;
type ContentInsert = typeof pmSmContents.$inferInsert;
type ContentUpdate = Partial<Omit<ContentInsert, 'id' | 'campaignId' | 'createdAt'>>;
type RenderInsert = typeof pmSmRenders.$inferInsert;

/** Contents that are still to be produced / reviewed / posted. */
export const OPEN_CONTENT_STATUSES: PmSmContentRow['status'][] = [
  'planned',
  'scripting',
  'rendering',
  'review',
  'approved',
  'postponed',
  'failed',
];
type RenderUpdate = Partial<Omit<RenderInsert, 'id' | 'campaignId' | 'createdAt'>>;

export interface MandateWithProject {
  mandate: PmMandateRow;
  project: PmProjectRow;
}

/** Social Media Manager AIgent tables (owned by the project-manager module). */
export function createSmRepository(db: DatabaseExecutor) {
  return {
    async listMandates(): Promise<MandateWithProject[]> {
      return db
        .select({ mandate: pmMandates, project: pmProjects })
        .from(pmMandates)
        .innerJoin(pmProjects, eq(pmProjects.id, pmMandates.projectId))
        .where(eq(pmMandates.department, 'social_media'))
        .orderBy(desc(pmMandates.createdAt));
    },

    /** The project's social media mandate (one per project and department). */
    async findMandateOfProject(projectId: string): Promise<MandateWithProject | undefined> {
      const [row] = await db
        .select({ mandate: pmMandates, project: pmProjects })
        .from(pmMandates)
        .innerJoin(pmProjects, eq(pmProjects.id, pmMandates.projectId))
        .where(and(eq(pmMandates.projectId, projectId), eq(pmMandates.department, 'social_media')));
      return row;
    },

    /** Campaigns of these mandates, newest first. */
    async campaignsOf(mandateIds: string[]): Promise<PmSmCampaignRow[]> {
      if (mandateIds.length === 0) return [];
      return db
        .select()
        .from(pmSmCampaigns)
        .where(inArray(pmSmCampaigns.mandateId, mandateIds))
        .orderBy(desc(pmSmCampaigns.createdAt));
    },

    async campaignsOfProject(projectId: string): Promise<PmSmCampaignRow[]> {
      return db.select().from(pmSmCampaigns).where(eq(pmSmCampaigns.projectId, projectId));
    },

    /** Moves every planned content of the campaign by `days` (new start date). */
    async shiftContents(campaignId: string, days: number): Promise<void> {
      if (days === 0) return;
      await db
        .update(pmSmContents)
        .set({ scheduledAt: sql`${pmSmContents.scheduledAt} + make_interval(days => ${days})` })
        .where(and(eq(pmSmContents.campaignId, campaignId), eq(pmSmContents.status, 'planned')));
    },

    /** The mandate's campaign that is not cancelled (at most one). */
    async openCampaignOfMandate(mandateId: string): Promise<PmSmCampaignRow | undefined> {
      const [row] = await db
        .select()
        .from(pmSmCampaigns)
        .where(and(eq(pmSmCampaigns.mandateId, mandateId), ne(pmSmCampaigns.status, 'cancelled')));
      return row;
    },

    /** The project's campaign that is not cancelled (one social mandate per project). */
    async openCampaignOfProject(projectId: string): Promise<PmSmCampaignRow | undefined> {
      const [row] = await db
        .select()
        .from(pmSmCampaigns)
        .where(and(eq(pmSmCampaigns.projectId, projectId), ne(pmSmCampaigns.status, 'cancelled')));
      return row;
    },

    async insertCampaign(values: CampaignInsert): Promise<PmSmCampaignRow> {
      const [row] = await db.insert(pmSmCampaigns).values(values).returning();
      return row!;
    },

    async updateCampaign(id: string, values: CampaignUpdate): Promise<void> {
      await db.update(pmSmCampaigns).set(values).where(eq(pmSmCampaigns.id, id));
    },

    async insertContents(values: ContentInsert[]): Promise<void> {
      if (values.length > 0) await db.insert(pmSmContents).values(values);
    },

    /** Status, ref and schedule of the contents of several campaigns (list stats). */
    async contentSummaries(campaignIds: string[]) {
      if (campaignIds.length === 0) return [];
      return db
        .select({
          campaignId: pmSmContents.campaignId,
          ref: pmSmContents.ref,
          status: pmSmContents.status,
          scheduledAt: pmSmContents.scheduledAt,
        })
        .from(pmSmContents)
        .where(inArray(pmSmContents.campaignId, campaignIds))
        .orderBy(asc(pmSmContents.scheduledAt));
    },

    async listContents(campaignId: string): Promise<PmSmContentRow[]> {
      return db
        .select()
        .from(pmSmContents)
        .where(eq(pmSmContents.campaignId, campaignId))
        .orderBy(asc(pmSmContents.sortOrder));
    },

    /** Replaces the calendar (before production: nothing else refers to the rows). */
    async deleteContents(campaignId: string): Promise<void> {
      await db.delete(pmSmContents).where(eq(pmSmContents.campaignId, campaignId));
    },

    /** Everything not posted (or being posted) is dropped. */
    async cancelContents(campaignId: string): Promise<void> {
      await db
        .update(pmSmContents)
        .set({ status: 'cancelled' })
        .where(
          and(
            eq(pmSmContents.campaignId, campaignId),
            inArray(pmSmContents.status, OPEN_CONTENT_STATUSES),
          ),
        );
    },

    async findContent(id: string): Promise<PmSmContentRow | undefined> {
      const [row] = await db.select().from(pmSmContents).where(eq(pmSmContents.id, id));
      return row;
    },

    async findContentForUpdate(id: string): Promise<PmSmContentRow | undefined> {
      const [row] = await db
        .select()
        .from(pmSmContents)
        .where(eq(pmSmContents.id, id))
        .for('update');
      return row;
    },

    async updateContent(id: string, values: ContentUpdate): Promise<void> {
      await db.update(pmSmContents).set(values).where(eq(pmSmContents.id, id));
    },

    /** Contents (any campaign) in these statuses due before `before`, earliest first. */
    async dueContents(
      statuses: PmSmContentRow['status'][],
      before: Date,
    ): Promise<{ content: PmSmContentRow; campaign: PmSmCampaignRow }[]> {
      return db
        .select({ content: pmSmContents, campaign: pmSmCampaigns })
        .from(pmSmContents)
        .innerJoin(pmSmCampaigns, eq(pmSmCampaigns.id, pmSmContents.campaignId))
        .where(
          and(
            eq(pmSmCampaigns.status, 'running'),
            inArray(pmSmContents.status, statuses),
            lte(pmSmContents.scheduledAt, before),
          ),
        )
        .orderBy(asc(pmSmContents.scheduledAt));
    },

    async campaignsWithStatus(status: PmSmCampaignRow['status']): Promise<PmSmCampaignRow[]> {
      return db.select().from(pmSmCampaigns).where(eq(pmSmCampaigns.status, status));
    },

    async findCampaign(id: string): Promise<PmSmCampaignRow | undefined> {
      const [row] = await db.select().from(pmSmCampaigns).where(eq(pmSmCampaigns.id, id));
      return row;
    },

    /** Open Social Media Manager decisions per project (Inbox items of the department). */
    async openDecisionCounts(): Promise<Map<string, number>> {
      const rows = await db
        .select({ projectId: pmDecisions.projectId, count: sql<number>`count(*)::int` })
        .from(pmDecisions)
        .where(
          and(
            eq(pmDecisions.status, 'open'),
            inArray(pmDecisions.kind, [
              'sm_strategy_review',
              'sm_content_review',
              'sm_content_issue',
            ]),
          ),
        )
        .groupBy(pmDecisions.projectId);
      return new Map(rows.map((row) => [row.projectId, row.count]));
    },

    // ---- Media storage ---------------------------------------------------------------

    async mediaSettings(): Promise<{ retentionDays: number | null }> {
      const [row] = await db.select().from(pmMediaSettings).where(eq(pmMediaSettings.id, 1));
      return { retentionDays: row ? row.retentionDays : 0 };
    },

    async setMediaSettings(retentionDays: number | null, userId: string): Promise<void> {
      await db
        .insert(pmMediaSettings)
        .values({ id: 1, retentionDays, updatedById: userId })
        .onConflictDoUpdate({
          target: pmMediaSettings.id,
          set: { retentionDays, updatedById: userId, updatedAt: new Date() },
        });
    },

    /** Posted contents whose video is still stored, posted at or before `before`. */
    async postedWithMedia(before: Date): Promise<PmSmContentRow[]> {
      return db
        .select()
        .from(pmSmContents)
        .where(
          and(
            eq(pmSmContents.status, 'published'),
            isNull(pmSmContents.mediaDeletedAt),
            lte(pmSmContents.publishedAt, before),
          ),
        );
    },

    /** Completed campaigns (finished at or before `before`) that still have files. */
    async completedCampaignsWithMedia(before: Date): Promise<string[]> {
      const rows = await db
        .selectDistinct({ id: pmSmCampaigns.id })
        .from(pmSmCampaigns)
        .innerJoin(pmSmRenders, eq(pmSmRenders.campaignId, pmSmCampaigns.id))
        .where(
          and(
            eq(pmSmCampaigns.status, 'completed'),
            lte(pmSmCampaigns.completedAt, before),
            isNotNull(pmSmRenders.videoKey),
          ),
        );
      return rows.map((row) => row.id);
    },

    /** Campaigns with their project title (storage overview). */
    async campaignsWithProject(
      ids: string[],
    ): Promise<{ campaign: PmSmCampaignRow; projectTitle: string }[]> {
      if (ids.length === 0) return [];
      return db
        .select({ campaign: pmSmCampaigns, projectTitle: pmProjects.title })
        .from(pmSmCampaigns)
        .innerJoin(pmProjects, eq(pmProjects.id, pmSmCampaigns.projectId))
        .where(inArray(pmSmCampaigns.id, ids));
    },

    /** Forget the files of a campaign (after they were removed from storage). */
    async clearCampaignMedia(campaignId: string): Promise<void> {
      await db
        .update(pmSmRenders)
        .set({ videoKey: null, thumbnailKey: null })
        .where(eq(pmSmRenders.campaignId, campaignId));
      await db
        .update(pmSmContents)
        .set({ mediaDeletedAt: new Date() })
        .where(and(eq(pmSmContents.campaignId, campaignId), isNull(pmSmContents.mediaDeletedAt)));
    },

    async contentsByIds(ids: string[]): Promise<PmSmContentRow[]> {
      if (ids.length === 0) return [];
      return db.select().from(pmSmContents).where(inArray(pmSmContents.id, ids));
    },

    /** Content renders that still have files. */
    async renderFilesOfContent(contentId: string): Promise<PmSmRenderRow[]> {
      return db
        .select()
        .from(pmSmRenders)
        .where(and(eq(pmSmRenders.contentId, contentId), isNotNull(pmSmRenders.videoKey)));
    },

    /** Renders by id (the contents' latest renders). */
    async rendersByIds(ids: string[]): Promise<PmSmRenderRow[]> {
      if (ids.length === 0) return [];
      return db.select().from(pmSmRenders).where(inArray(pmSmRenders.id, ids));
    },

    // ---- Renders ----------------------------------------------------------------------

    async insertRender(values: RenderInsert): Promise<PmSmRenderRow> {
      const [row] = await db.insert(pmSmRenders).values(values).returning();
      return row!;
    },

    async findRender(id: string): Promise<PmSmRenderRow | undefined> {
      const [row] = await db.select().from(pmSmRenders).where(eq(pmSmRenders.id, id));
      return row;
    },

    async updateRender(id: string, values: RenderUpdate): Promise<void> {
      await db.update(pmSmRenders).set(values).where(eq(pmSmRenders.id, id));
    },

    async deleteRender(id: string): Promise<void> {
      await db.delete(pmSmRenders).where(eq(pmSmRenders.id, id));
    },

    /** Sample renders of a campaign, newest first. */
    async listSamples(campaignId: string): Promise<PmSmRenderRow[]> {
      return db
        .select()
        .from(pmSmRenders)
        .where(and(eq(pmSmRenders.campaignId, campaignId), eq(pmSmRenders.kind, 'sample')))
        .orderBy(desc(pmSmRenders.createdAt));
    },

    /** Queued renders, oldest first (queue positions). */
    async queuedRenders(): Promise<Pick<PmSmRenderRow, 'id' | 'createdAt'>[]> {
      return db
        .select({ id: pmSmRenders.id, createdAt: pmSmRenders.createdAt })
        .from(pmSmRenders)
        .where(eq(pmSmRenders.status, 'queued'))
        .orderBy(asc(pmSmRenders.createdAt));
    },

    /**
     * Takes the next queued render (one worker, one render at a time): samples first, then
     * urgent content, then the rest. Outside the off-peak hours only urgent content and content
     * due before `contentDueBefore` is taken.
     */
    async claimNextRender(contentDueBefore: Date | null): Promise<PmSmRenderRow | undefined> {
      const contentFilter = contentDueBefore
        ? sql`c.scheduled_at < ${contentDueBefore.toISOString()}`
        : sql`true`;
      const [row] = await db
        .update(pmSmRenders)
        .set({ status: 'running', startedAt: new Date(), progress: 0 })
        .where(
          eq(
            pmSmRenders.id,
            sql`(select r.id from pm_sm_renders r left join pm_sm_contents c on c.id = r.content_id
                 where r.status = 'queued' and (r.kind = 'sample' or r.urgent or ${contentFilter})
                 order by (r.kind = 'sample') desc, r.urgent desc, r.created_at
                 limit 1 for update of r skip locked)`,
          ),
        )
        .returning();
      return row;
    },

    /**
     * Renders left running by a stopped server: content renders go back to the queue,
     * samples fail (the owner can ask again).
     */
    async recoverStaleRenders(message: string): Promise<number> {
      await db
        .update(pmSmRenders)
        .set({ status: 'queued', progress: 0, startedAt: null })
        .where(and(eq(pmSmRenders.status, 'running'), eq(pmSmRenders.kind, 'content')));
      const rows = await db
        .update(pmSmRenders)
        .set({ status: 'failed', errorMessage: message, finishedAt: new Date() })
        .where(eq(pmSmRenders.status, 'running'))
        .returning({ id: pmSmRenders.id });
      return rows.length;
    },

    /** Stops the campaign's renders (cancel campaign/project). */
    async cancelRenders(campaignId: string): Promise<void> {
      await db
        .update(pmSmRenders)
        .set({ status: 'cancelled', finishedAt: new Date() })
        .where(
          and(
            eq(pmSmRenders.campaignId, campaignId),
            inArray(pmSmRenders.status, ['queued', 'running']),
          ),
        );
    },
  };
}

export type SmRepository = ReturnType<typeof createSmRepository>;
