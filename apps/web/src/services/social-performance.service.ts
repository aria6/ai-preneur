import {
  instagramMediaPageSchema,
  instagramOverviewResponseSchema,
  type InstagramMediaPageDto,
  type InstagramOverviewDto,
  type PerformanceRangeDays,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

/** Performance is read per account (Akun Sosial Media). */
const accountUrl = (id: string) => `/social/performance/accounts/${encodeURIComponent(id)}`;

export async function getInstagramOverview(
  id: string,
  options: { days: PerformanceRangeDays; refresh?: boolean; signal?: AbortSignal },
): Promise<InstagramOverviewDto> {
  const query = new URLSearchParams({ days: String(options.days) });
  if (options.refresh) query.set('refresh', 'true');
  return (
    await apiClient.get(`${accountUrl(id)}/instagram/overview?${query.toString()}`, {
      schema: instagramOverviewResponseSchema,
      signal: options.signal ?? null,
    })
  ).overview;
}

export async function getInstagramMedia(
  id: string,
  options: { after?: string | null; refresh?: boolean; signal?: AbortSignal } = {},
): Promise<InstagramMediaPageDto> {
  const query = new URLSearchParams();
  if (options.after) query.set('after', options.after);
  if (options.refresh) query.set('refresh', 'true');
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  return apiClient.get(`${accountUrl(id)}/instagram/media${suffix}`, {
    schema: instagramMediaPageSchema,
    signal: options.signal ?? null,
  });
}
