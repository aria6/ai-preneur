import type { DatabaseExecutor, PmTaskRow } from '@ai-preneur/database';
import type { SmCalendarItem } from '@ai-preneur/shared';

import type { SocialMediaLookup } from '../../social-media/index.js';
import { createPmRepository } from '../pm.repository.js';
import { createSmRepository } from './sm.repository.js';

const WIB_OFFSET_HOURS = 7;

/** Day N of a campaign starting on `startDate` (YYYY-MM-DD, WIB) at "HH:MM" WIB. */
export function scheduledAt(startDate: string, day: number, time: string): Date {
  const [year, month, date] = startDate.split('-').map(Number) as [number, number, number];
  const [hours, minutes] = time.split(':').map(Number) as [number, number];
  return new Date(
    Date.UTC(year, month - 1, date + day - 1, hours - WIB_OFFSET_HOURS, minutes, 0, 0),
  );
}

/** Today in Asia/Jakarta as YYYY-MM-DD. */
export function todayWib(now = new Date()): string {
  return new Date(now.getTime() + WIB_OFFSET_HOURS * 3_600_000).toISOString().slice(0, 10);
}

export type CalendarItem = SmCalendarItem;

/** The campaign's reservation of its account in Akun Sosial Media. */
export const campaignHolderRef = (campaignId: string) => `pm-campaign:${campaignId}`;

/**
 * Cancels the project's open campaign (project cancelled, or the owner stops the
 * campaign): its account is released, its review closed, planned content dropped.
 * Returns the running campaign job, if any, so the caller can stop it.
 */
export async function cancelOpenCampaign(
  tx: DatabaseExecutor,
  social: Pick<SocialMediaLookup, 'release'>,
  projectId: string,
  userId: string | null,
): Promise<{ runningJobId: string | null; cancelled: boolean }> {
  const sm = createSmRepository(tx);
  const pm = createPmRepository(tx);
  const campaign = await sm.openCampaignOfProject(projectId);
  if (!campaign || campaign.status === 'completed') return { runningJobId: null, cancelled: false };

  let running: { id: string } | undefined;
  for (const kind of ['sm_strategy', 'sm_produce', 'sm_evaluation'] as const)
    running = (await pm.cancelJobsOfKind(projectId, kind)) ?? running;

  await pm.resolveProjectDecisions(
    projectId,
    ['sm_strategy_review', 'sm_content_review', 'sm_content_issue'],
    userId,
  );
  await pm.supersedePending(projectId, 'sm_strategy');
  await sm.cancelContents(campaign.id);
  // A running render notices this and stops; its files are removed by the render worker.
  await sm.cancelRenders(campaign.id);
  await sm.updateCampaign(campaign.id, { status: 'cancelled' });
  await social.release(tx, campaignHolderRef(campaign.id));
  await pm.updateMandate(campaign.mandateId, { status: 'awaiting_department' });
  return { runningJobId: running?.id ?? null, cancelled: true };
}

/** Releases the accounts of all the project's campaigns (project deleted). */
export async function releaseProjectAccounts(
  tx: DatabaseExecutor,
  social: Pick<SocialMediaLookup, 'release'>,
  projectId: string,
): Promise<void> {
  const sm = createSmRepository(tx);
  for (const campaign of await sm.campaignsOfProject(projectId))
    await social.release(tx, campaignHolderRef(campaign.id));
}

/**
 * Tasks the mandate's department tasks depend on (outside the mandate itself): the
 * campaign starts only when they are resolved, and their results feed the strategy.
 */
export function mandatePrerequisites(tasks: readonly PmTaskRow[], mandateId: string): PmTaskRow[] {
  const own = tasks.filter((task) => task.mandateId === mandateId);
  const ownRefs = new Set(own.map((task) => task.ref));
  const refs = new Set(own.flatMap((task) => task.dependsOn).filter((ref) => !ownRefs.has(ref)));
  return tasks.filter((task) => refs.has(task.ref));
}

export const isResolvedTask = (task: PmTaskRow) =>
  task.status === 'done' || task.status === 'cancelled';
