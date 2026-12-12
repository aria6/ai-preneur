import {
  smIllustrationListResponseSchema,
  type SmIllustrationListResponse,
  type UpdateSmIllustrationRequest,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

const BASE = '/system/illustrations';
const schema = smIllustrationListResponseSchema;

export const listIllustrations = (signal?: AbortSignal): Promise<SmIllustrationListResponse> =>
  apiClient.get(BASE, { schema, signal: signal ?? null });

export const updateIllustration = (id: string, body: UpdateSmIllustrationRequest) =>
  apiClient.patch(`${BASE}/${encodeURIComponent(id)}`, { body, schema });

export const redrawIllustration = (id: string, note: string) =>
  apiClient.post(`${BASE}/${encodeURIComponent(id)}/redraw`, {
    body: note.trim() ? { note: note.trim() } : {},
    schema,
  });

export const deleteIllustration = (id: string) =>
  apiClient.delete(`${BASE}/${encodeURIComponent(id)}`, { schema });
