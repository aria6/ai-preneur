import { z } from 'zod';

/**
 * Sistem → Penyimpanan Aset: disk used by rendered campaign videos and how long they are
 * kept after posting.
 */

/** Days a video is kept after it was posted; null = forever. */
export const MEDIA_RETENTION_OPTIONS = [0, 7, 30, null] as const;
export type MediaRetentionDays = (typeof MEDIA_RETENTION_OPTIONS)[number];
export const mediaRetentionLabel = (days: MediaRetentionDays): string =>
  days === null
    ? 'Tidak pernah dihapus'
    : days === 0
      ? 'Langsung setelah tayang'
      : `${days} hari setelah tayang`;

export const updateMediaSettingsRequestSchema = z.object({
  retentionDays: z.union([z.literal(0), z.literal(7), z.literal(30), z.null()], {
    error: 'Pilihan masa simpan tidak dikenal',
  }),
});
export type UpdateMediaSettingsRequest = z.infer<typeof updateMediaSettingsRequestSchema>;

const usageSchema = z.object({ bytes: z.number(), files: z.number().int() });

export const mediaCampaignUsageSchema = z.object({
  campaignId: z.string(),
  /** Null when the campaign row is gone (orphaned files). */
  projectId: z.string().nullable(),
  projectTitle: z.string().nullable(),
  accountUsername: z.string().nullable(),
  status: z.string().nullable(),
  total: usageSchema,
  /** Template sample videos. */
  samples: usageSchema,
  /** Videos already posted, waiting for the retention period. */
  posted: usageSchema,
  /** Videos not posted yet (in review / approved / postponed …). */
  pending: usageSchema,
  /** Files can be deleted by hand (campaign finished, cancelled or gone). */
  deletable: z.boolean(),
});
export type MediaCampaignUsageDto = z.infer<typeof mediaCampaignUsageSchema>;

export const mediaStorageOverviewSchema = z.object({
  mediaDir: z.string(),
  /** File system holding the media folder; null when it cannot be read. */
  disk: z.object({ totalBytes: z.number(), freeBytes: z.number() }).nullable(),
  total: usageSchema,
  campaigns: z.array(mediaCampaignUsageSchema),
  retentionDays: z.union([z.literal(0), z.literal(7), z.literal(30), z.null()]),
  /** Posted videos past the retention period not removed yet (removed hourly). */
  overdue: usageSchema,
});
export type MediaStorageOverviewDto = z.infer<typeof mediaStorageOverviewSchema>;
