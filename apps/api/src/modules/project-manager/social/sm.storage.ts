import { readdir, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';

import type { Database, PmSmContentRow } from '@ai-preneur/database';
import type {
  MediaCampaignUsageDto,
  MediaRetentionDays,
  MediaStorageOverviewDto,
} from '@ai-preneur/shared';

import type { AuthContext } from '../../iam/index.js';
import { conflict } from '../../../core/errors.js';
import type { Logger } from '../../../core/logger.js';
import { campaignMediaPrefix, type MediaStorage } from '../../../core/media-storage.js';
import { createSmRepository } from './sm.repository.js';

const DAY_MS = 86_400_000;

interface Usage {
  bytes: number;
  files: number;
}
const empty = (): Usage => ({ bytes: 0, files: 0 });
const add = (target: Usage, usage: Usage) => {
  target.bytes += usage.bytes;
  target.files += usage.files;
};

async function entries(dir: string): Promise<string[]> {
  return readdir(dir).catch(() => [] as string[]);
}

/** Size and file count of a folder (recursive). */
async function folderUsage(dir: string): Promise<Usage> {
  const usage = empty();
  for (const name of await entries(dir)) {
    const path = join(dir, name);
    const info = await stat(path).catch(() => null);
    if (!info) continue;
    if (info.isDirectory()) add(usage, await folderUsage(path));
    else {
      usage.bytes += info.size;
      usage.files += 1;
    }
  }
  return usage;
}

/** Removes the stored files of a posted content (retention). */
export async function removeContentMedia(
  db: Database,
  media: MediaStorage,
  content: PmSmContentRow,
): Promise<void> {
  const sm = createSmRepository(db);
  for (const render of await sm.renderFilesOfContent(content.id)) {
    await media.remove(`${campaignMediaPrefix(render.campaignId)}/${render.id}`);
    await sm.updateRender(render.id, { videoKey: null, thumbnailKey: null });
  }
  await sm.updateContent(content.id, { mediaDeletedAt: new Date() });
}

/**
 * Sistem → Penyimpanan Aset: what the campaign videos use on disk, how long posted videos
 * are kept, and the clean-up the campaign runner applies.
 */
export function createMediaStorageService(deps: {
  db: Database;
  logger: Logger;
  media: MediaStorage;
}) {
  const { db, logger, media } = deps;
  const sm = createSmRepository(db);

  /** Applies the retention period: posted videos and finished campaigns past it. */
  async function sweep(now = new Date()): Promise<number> {
    const { retentionDays } = await sm.mediaSettings();
    if (retentionDays === null) return 0;
    const before = new Date(now.getTime() - retentionDays * DAY_MS);
    let removed = 0;
    for (const content of await sm.postedWithMedia(before)) {
      await removeContentMedia(db, media, content);
      removed += 1;
    }
    for (const campaignId of await sm.completedCampaignsWithMedia(before)) {
      await media.remove(campaignMediaPrefix(campaignId));
      await sm.clearCampaignMedia(campaignId);
      removed += 1;
    }
    if (removed > 0) logger.info('Media retention applied', { removed, retentionDays });
    return removed;
  }

  return {
    sweep,

    async retentionDays(): Promise<number | null> {
      return (await sm.mediaSettings()).retentionDays;
    },

    async overview(): Promise<MediaStorageOverviewDto> {
      const { retentionDays } = await sm.mediaSettings();
      const campaignsDir = media.path('campaigns');
      const campaignIds = (await entries(campaignsDir)).filter(isUuid);
      const known = new Map(
        (await sm.campaignsWithProject(campaignIds)).map((row) => [row.campaign.id, row]),
      );

      const renderIds = new Map<string, string[]>();
      for (const campaignId of campaignIds)
        renderIds.set(campaignId, await entries(join(campaignsDir, campaignId)));
      const renders = new Map(
        (await sm.rendersByIds([...renderIds.values()].flat().filter(isUuid))).map((r) => [
          r.id,
          r,
        ]),
      );
      const contents = new Map(
        (
          await sm.contentsByIds([
            ...new Set([...renders.values()].flatMap((r) => (r.contentId ? [r.contentId] : []))),
          ])
        ).map((c) => [c.id, c]),
      );

      const overdueBefore = retentionDays === null ? null : Date.now() - retentionDays * DAY_MS;
      const total = empty();
      const overdue = empty();
      const campaigns: MediaCampaignUsageDto[] = [];
      for (const campaignId of campaignIds) {
        const usage = {
          total: empty(),
          samples: empty(),
          posted: empty(),
          pending: empty(),
        };
        for (const renderId of renderIds.get(campaignId) ?? []) {
          const files = await folderUsage(join(campaignsDir, campaignId, renderId));
          add(usage.total, files);
          const render = renders.get(renderId);
          const content = render?.contentId ? contents.get(render.contentId) : undefined;
          if (render?.kind === 'sample') add(usage.samples, files);
          else if (content?.status === 'published') {
            add(usage.posted, files);
            if (
              overdueBefore !== null &&
              content.publishedAt &&
              content.publishedAt.getTime() <= overdueBefore
            )
              add(overdue, files);
          } else add(usage.pending, files);
        }
        if (usage.total.files === 0) continue;
        add(total, usage.total);
        const row = known.get(campaignId);
        campaigns.push({
          campaignId,
          projectId: row?.campaign.projectId ?? null,
          projectTitle: row?.projectTitle ?? null,
          accountUsername: row?.campaign.accountUsername ?? null,
          status: row?.campaign.status ?? null,
          ...usage,
          deletable:
            !row || row.campaign.status === 'completed' || row.campaign.status === 'cancelled',
        });
      }
      campaigns.sort((a, b) => b.total.bytes - a.total.bytes);

      let disk: MediaStorageOverviewDto['disk'] = null;
      try {
        const info = await statfs(media.root).catch(() => statfs(join(media.root, '..')));
        disk = { totalBytes: info.blocks * info.bsize, freeBytes: info.bavail * info.bsize };
      } catch {
        disk = null;
      }

      return {
        mediaDir: media.root,
        disk,
        total,
        campaigns,
        retentionDays: retentionDays as MediaRetentionDays,
        overdue,
      };
    },

    async setRetention(auth: AuthContext, retentionDays: MediaRetentionDays): Promise<void> {
      await sm.setMediaSettings(retentionDays, auth.user.id);
      logger.info('Media retention changed', { retentionDays, userId: auth.user.id });
      await sweep();
    },

    /** Deletes all files of a finished / cancelled / removed campaign. */
    async deleteCampaignMedia(auth: AuthContext, campaignId: string): Promise<void> {
      const [row] = await sm.campaignsWithProject([campaignId]);
      if (row && row.campaign.status !== 'completed' && row.campaign.status !== 'cancelled')
        throw conflict('Campaign masih berjalan: videonya masih dipakai untuk review dan posting.');
      await media.remove(campaignMediaPrefix(campaignId));
      if (row) await sm.clearCampaignMedia(campaignId);
      logger.info('Campaign media deleted', { campaignId, userId: auth.user.id });
    },
  };
}

const isUuid = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

export type MediaStorageService = ReturnType<typeof createMediaStorageService>;
