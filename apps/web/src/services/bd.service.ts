import {
  bdCaseListResponseSchema,
  bdCaseResponseSchema,
  bdSettingsResponseSchema,
  type BdCriteria,
  type BdCaseItemDto,
  type BdCaseResponse,
  type BdEditableStage,
  type BdSettings,
  type CreateBdCaseRequest,
} from '@ai-preneur/shared';
import { z } from 'zod';

import { apiClient } from './api-client';

/** BD Manager AIgent "Cek Proyeksi" (Business Development AIgency). */
const BASE = '/bd';
const caseUrl = (id: string) => `${BASE}/cases/${encodeURIComponent(id)}`;
const detail = { schema: bdCaseResponseSchema };

export async function listCases(
  filter: { bankIdeaId?: string } = {},
  signal?: AbortSignal,
): Promise<BdCaseItemDto[]> {
  const query = filter.bankIdeaId ? `?bankIdeaId=${encodeURIComponent(filter.bankIdeaId)}` : '';
  return (
    await apiClient.get(`${BASE}/cases${query}`, {
      schema: bdCaseListResponseSchema,
      signal: signal ?? null,
    })
  ).items;
}

export function createCase(input: CreateBdCaseRequest): Promise<BdCaseResponse> {
  return apiClient.post(`${BASE}/cases`, { ...detail, body: input });
}

export function getCase(id: string, signal?: AbortSignal): Promise<BdCaseResponse> {
  return apiClient.get(caseUrl(id), { ...detail, signal: signal ?? null });
}

export async function deleteCase(id: string): Promise<void> {
  await apiClient.delete(caseUrl(id), { schema: z.object({ deleted: z.boolean() }) });
}

export function updateSection(
  id: string,
  stage: BdEditableStage,
  content: unknown,
): Promise<BdCaseResponse> {
  return apiClient.put(`${caseUrl(id)}/sections/${stage}`, { ...detail, body: { content } });
}

export function updateCriteria(id: string, criteria: BdCriteria): Promise<BdCaseResponse> {
  return apiClient.put(`${caseUrl(id)}/criteria`, { ...detail, body: { criteria } });
}

export function reviseCase(id: string, note: string): Promise<BdCaseResponse> {
  return apiClient.post(`${caseUrl(id)}/revise`, { ...detail, body: { note } });
}

export function recalculateCase(id: string): Promise<BdCaseResponse> {
  return apiClient.post(`${caseUrl(id)}/recalculate`, detail);
}

export function refreshConclusion(id: string): Promise<BdCaseResponse> {
  return apiClient.post(`${caseUrl(id)}/conclusion/refresh`, detail);
}

export function retryCase(id: string): Promise<BdCaseResponse> {
  return apiClient.post(`${caseUrl(id)}/retry`, detail);
}

export function approveCase(id: string): Promise<BdCaseResponse> {
  return apiClient.post(`${caseUrl(id)}/approve`, detail);
}

export async function getSettings(signal?: AbortSignal): Promise<BdSettings> {
  return (
    await apiClient.get(`${BASE}/settings`, {
      schema: bdSettingsResponseSchema,
      signal: signal ?? null,
    })
  ).settings;
}

export async function saveSettings(settings: BdSettings): Promise<BdSettings> {
  return (
    await apiClient.put(`${BASE}/settings`, { schema: bdSettingsResponseSchema, body: settings })
  ).settings;
}
