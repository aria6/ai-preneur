import {
  and,
  desc,
  eq,
  inArray,
  ne,
  pmDocuments,
  pmProjects,
  pmSmCampaigns,
  type Database,
} from '@ai-preneur/database';
import type { PmIdeaSnapshot, SmStrategyContent } from '@ai-preneur/shared';

/**
 * What the Social Media Manager knows about an account's campaign, as plain text for other
 * agents (Admin Sosmed answers comments/DMs and drafts the Catatan Akun from it).
 */
export function createCampaignContextLookup(deps: { db: Database }) {
  const { db } = deps;

  return {
    /** Campaigns per account (cancelled left out), newest first. */
    async campaignsFor(
      accountIds: readonly string[],
    ): Promise<Map<string, { projectId: string; title: string; active: boolean }[]>> {
      const result = new Map<string, { projectId: string; title: string; active: boolean }[]>();
      if (accountIds.length === 0) return result;
      const rows = await db
        .select({
          accountId: pmSmCampaigns.accountId,
          projectId: pmSmCampaigns.projectId,
          title: pmProjects.title,
          status: pmSmCampaigns.status,
        })
        .from(pmSmCampaigns)
        .innerJoin(pmProjects, eq(pmProjects.id, pmSmCampaigns.projectId))
        .where(
          and(
            inArray(pmSmCampaigns.accountId, [...accountIds]),
            ne(pmSmCampaigns.status, 'cancelled'),
          ),
        )
        .orderBy(desc(pmSmCampaigns.updatedAt));
      for (const row of rows) {
        if (!row.accountId) continue;
        const list = result.get(row.accountId) ?? [];
        if (list.some((entry) => entry.projectId === row.projectId)) continue;
        list.push({
          projectId: row.projectId,
          title: row.title,
          active: row.status !== 'completed',
        });
        result.set(row.accountId, list);
      }
      return result;
    },

    async contextFor(accountId: string): Promise<string | null> {
      const [campaign] = await db
        .select({
          projectId: pmSmCampaigns.projectId,
          title: pmProjects.title,
          goal: pmProjects.goal,
          idea: pmProjects.ideaSnapshot,
        })
        .from(pmSmCampaigns)
        .innerJoin(pmProjects, eq(pmProjects.id, pmSmCampaigns.projectId))
        .where(
          and(
            eq(pmSmCampaigns.accountId, accountId),
            inArray(pmSmCampaigns.status, ['running', 'waiting_account', 'completed']),
          ),
        )
        .orderBy(desc(pmSmCampaigns.updatedAt))
        .limit(1);
      if (!campaign) return null;

      const [strategyDoc] = await db
        .select({ content: pmDocuments.content })
        .from(pmDocuments)
        .where(
          and(
            eq(pmDocuments.projectId, campaign.projectId),
            eq(pmDocuments.kind, 'sm_strategy'),
            eq(pmDocuments.status, 'approved'),
          ),
        )
        .orderBy(desc(pmDocuments.version))
        .limit(1);
      const strategy = strategyDoc?.content as SmStrategyContent | undefined;
      const idea = campaign.idea as PmIdeaSnapshot | null;

      return [
        `Project: ${campaign.title}`,
        `Sasaran: ${campaign.goal}`,
        idea ? `Ide: ${idea.title} — ${idea.summary}` : null,
        strategy ? `Arah campaign: ${strategy.summary}` : null,
        strategy ? `Target penonton: ${strategy.audience}` : null,
        strategy?.pillars.length
          ? `Pilar konten: ${strategy.pillars.map((pillar) => pillar.name).join(', ')}`
          : null,
        strategy?.research.length ? `Temuan riset:\n- ${strategy.research.join('\n- ')}` : null,
      ]
        .filter(Boolean)
        .join('\n');
    },
  };
}
