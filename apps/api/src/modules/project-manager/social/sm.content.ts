import type { DatabaseExecutor, PmSmCampaignRow, PmSmContentRow } from '@ai-preneur/database';
import { SM_DEFAULT_VOICES, type SmVideoRecipe, type SmVoiceSettings } from '@ai-preneur/shared';

import { createPmRepository } from '../pm.repository.js';
import { createSmRepository } from './sm.repository.js';
import { normalizeThemeRef } from './sm.themes.js';

/**
 * The life of one content piece after the strategy is approved:
 * planned → scripting (Creator) → rendering → review (owner) → approved → publishing →
 * published. Not approved 30 minutes before its time → postponed (never posted).
 */

const whenFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});

/** "Sab, 12 Des 19.00" (WIB). */
export const contentWhen = (date: Date): string => whenFormatter.format(date).replace(',', '');

/** The campaign's narration voice (the language's default until one is chosen). */
export function campaignVoice(campaign: PmSmCampaignRow): SmVoiceSettings {
  return {
    voice: campaign.voice ?? SM_DEFAULT_VOICES[campaign.language] ?? 'id-ID-ArdiNeural',
    rate: campaign.voiceRate,
    pitch: campaign.voicePitch,
  };
}

/** What a render snapshots of the campaign (stored in `pm_sm_renders.voice`). */
/** `palette`: a built-in palette key or `tema:<id>` (an AI theme, loaded at render time). */
export type SmRenderLook = SmVoiceSettings & {
  palette?: string;
  music?: boolean;
  /** Background motif chosen for the campaign (else the theme's). */
  backdrop?: string;
};

export function campaignRenderLook(campaign: PmSmCampaignRow): SmRenderLook {
  return {
    ...campaignVoice(campaign),
    palette: normalizeThemeRef(campaign.videoPalette),
    music: campaign.videoMusic,
    ...(campaign.videoBackdrop ? { backdrop: campaign.videoBackdrop } : {}),
  };
}

/**
 * Queues the content's video with its (new) script: rendering → review. Rendered right away
 * when the owner is waiting (their own edit, or "Produksi sekarang").
 */
export async function queueContentRender(
  tx: DatabaseExecutor,
  campaign: PmSmCampaignRow,
  content: PmSmContentRow,
  recipe: SmVideoRecipe,
  userId: string | null,
): Promise<void> {
  const sm = createSmRepository(tx);
  const render = await sm.insertRender({
    campaignId: campaign.id,
    contentId: content.id,
    kind: 'content',
    urgent: userId !== null || content.rushRequestedAt !== null,
    template: recipe.template,
    recipe,
    voice: campaignRenderLook(campaign),
    requestedById: userId,
  });
  await createPmRepository(tx).resolveDecision(content.id, 'revised', userId);
  await sm.updateContent(content.id, {
    status: 'rendering',
    recipe,
    renderId: render.id,
    revisionNote: null,
    errorMessage: null,
    approvedAt: null,
    approvedById: null,
  });
}

const reviewTitle = (content: PmSmContentRow) =>
  `${content.ref} · ${content.title} (tayang ${contentWhen(content.scheduledAt)})`.slice(0, 300);

/** The video is ready: the owner reviews it (Inbox). */
export async function openContentReview(
  tx: DatabaseExecutor,
  campaign: PmSmCampaignRow,
  content: PmSmContentRow,
): Promise<void> {
  const pm = createPmRepository(tx);
  await pm.resolveDecision(content.id, 'revised', null);
  await createSmRepository(tx).updateContent(content.id, {
    status: 'review',
    reviewOpenedAt: new Date(),
    remindedAt: null,
    errorMessage: null,
  });
  await pm.insertDecision({
    projectId: campaign.projectId,
    kind: 'sm_content_review',
    refId: content.id,
    title: reviewTitle(content),
  });
}

/** H-3: the open review decision is renamed so it stands out in the Inbox. */
export async function remindContentReview(
  tx: DatabaseExecutor,
  campaign: PmSmCampaignRow,
  content: PmSmContentRow,
): Promise<void> {
  const pm = createPmRepository(tx);
  await pm.resolveDecision(content.id, 'cancelled', null);
  await pm.insertDecision({
    projectId: campaign.projectId,
    kind: 'sm_content_review',
    refId: content.id,
    title: `Segera tinjau — ${reviewTitle(content)}`.slice(0, 300),
  });
  await createSmRepository(tx).updateContent(content.id, { remindedAt: new Date() });
}

/** Postponed (not approved in time) or failed: never posted; the owner decides. */
export async function raiseContentIssue(
  tx: DatabaseExecutor,
  campaign: PmSmCampaignRow,
  content: PmSmContentRow,
  status: 'postponed' | 'failed',
  message: string,
): Promise<void> {
  const pm = createPmRepository(tx);
  await pm.resolveDecision(content.id, 'cancelled', null);
  await createSmRepository(tx).updateContent(content.id, {
    status,
    errorMessage: message.slice(0, 1000),
    nextAttemptAt: null,
  });
  await pm.insertDecision({
    projectId: campaign.projectId,
    kind: 'sm_content_issue',
    refId: content.id,
    title:
      `${status === 'postponed' ? 'Ditunda' : 'Gagal'}: ${content.ref} · ${content.title}`.slice(
        0,
        300,
      ),
  });
}
