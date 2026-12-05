import {
  mediaStorageOverviewSchema,
  type MediaRetentionDays,
  type MediaStorageOverviewDto,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

const BASE = '/system/storage';

export const getStorage = (signal?: AbortSignal): Promise<MediaStorageOverviewDto> =>
  apiClient.get(BASE, { schema: mediaStorageOverviewSchema, signal: signal ?? null });

export const setRetention = (retentionDays: MediaRetentionDays) =>
  apiClient.put(`${BASE}/settings`, {
    body: { retentionDays },
    schema: mediaStorageOverviewSchema,
  });

export const deleteCampaignMedia = (campaignId: string) =>
  apiClient.delete(`${BASE}/campaigns/${encodeURIComponent(campaignId)}`, {
    schema: mediaStorageOverviewSchema,
  });
