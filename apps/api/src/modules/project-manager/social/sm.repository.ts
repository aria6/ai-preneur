import {
  and,
  asc,
  desc,
  eq,
  inArray,
  max,
  ne,
  pmMandates,
  pmProjects,
  pmSmCampaigns,
  pmSmContents,
  type DatabaseExecutor,
  type PmMandateRow,
  type PmProjectRow,
  type PmSmCampaignRow,
  type PmSmContentRow,
} from '@ai-preneur/database';
import { SM_ACTIVE_CAMPAIGN_STATUSES } from '@ai-preneur/shared';

type CampaignInsert = typeof pmSmCampaigns.$inferInsert;
type CampaignUpdate = Partial<Omit<CampaignInsert, 'id' | 'projectId' | 'mandateId' | 'createdAt'>>;
type ContentInsert = typeof pmSmContents.$inferInsert;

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

    /** Campaigns that hold an account now, with their project and last content time. */
    async activeCampaigns(): Promise<
      { campaign: PmSmCampaignRow; projectTitle: string; lastContentAt: Date | null }[]
    > {
      const rows = await db
        .select({ campaign: pmSmCampaigns, projectTitle: pmProjects.title })
        .from(pmSmCampaigns)
        .innerJoin(pmProjects, eq(pmProjects.id, pmSmCampaigns.projectId))
        .where(inArray(pmSmCampaigns.status, [...SM_ACTIVE_CAMPAIGN_STATUSES]));
      if (rows.length === 0) return [];
      const last = await db
        .select({ campaignId: pmSmContents.campaignId, at: max(pmSmContents.scheduledAt) })
        .from(pmSmContents)
        .where(
          inArray(
            pmSmContents.campaignId,
            rows.map((row) => row.campaign.id),
          ),
        )
        .groupBy(pmSmContents.campaignId);
      return rows.map((row) => ({
        ...row,
        lastContentAt: last.find((entry) => entry.campaignId === row.campaign.id)?.at ?? null,
      }));
    },

    async insertContents(values: ContentInsert[]): Promise<void> {
      if (values.length > 0) await db.insert(pmSmContents).values(values);
    },

    async listContents(campaignId: string): Promise<PmSmContentRow[]> {
      return db
        .select()
        .from(pmSmContents)
        .where(eq(pmSmContents.campaignId, campaignId))
        .orderBy(asc(pmSmContents.sortOrder));
    },

    async cancelContents(campaignId: string): Promise<void> {
      await db
        .update(pmSmContents)
        .set({ status: 'cancelled' })
        .where(and(eq(pmSmContents.campaignId, campaignId), eq(pmSmContents.status, 'planned')));
    },
  };
}

export type SmRepository = ReturnType<typeof createSmRepository>;
