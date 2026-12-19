import {
  bdMandateDetailResponseSchema,
  bdMandateListResponseSchema,
  bdSettingsResponseSchema,
  type BdCapitalVersion,
  type BdEditableStage,
  type BdMandateDetailResponse,
  type BdMandateItemDto,
  type BdSettings,
  type BdStage,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

/** BD Manager AIgent (the Business Development department of PM HQ), addressed by project id. */
const BASE = '/pm-hq/bd';
const projectUrl = (projectId: string) => `${BASE}/projects/${encodeURIComponent(projectId)}`;
const detail = { schema: bdMandateDetailResponseSchema };

export async function listMandates(signal?: AbortSignal): Promise<BdMandateItemDto[]> {
  return (
    await apiClient.get(`${BASE}/mandates`, {
      schema: bdMandateListResponseSchema,
      signal: signal ?? null,
    })
  ).items;
}

export function getMandate(
  projectId: string,
  signal?: AbortSignal,
): Promise<BdMandateDetailResponse> {
  return apiClient.get(projectUrl(projectId), { ...detail, signal: signal ?? null });
}

export function approveStage(
  projectId: string,
  stage: BdStage,
  content?: unknown,
): Promise<BdMandateDetailResponse> {
  return apiClient.post(`${projectUrl(projectId)}/approve`, {
    ...detail,
    body: content === undefined ? { stage } : { stage, content },
  });
}

export function reviseStage(projectId: string, note: string): Promise<BdMandateDetailResponse> {
  return apiClient.post(`${projectUrl(projectId)}/revise`, { ...detail, body: { note } });
}

export function retryStage(projectId: string): Promise<BdMandateDetailResponse> {
  return apiClient.post(`${projectUrl(projectId)}/retry`, detail);
}

export function updateStage(
  projectId: string,
  stage: BdEditableStage,
  content: unknown,
): Promise<BdMandateDetailResponse> {
  return apiClient.put(`${projectUrl(projectId)}/stages/${stage}`, {
    ...detail,
    body: { content },
  });
}

export function setCapitalVersion(
  projectId: string,
  version: BdCapitalVersion,
): Promise<BdMandateDetailResponse> {
  return apiClient.put(`${projectUrl(projectId)}/capital-version`, {
    ...detail,
    body: { version },
  });
}

export function refreshConclusion(projectId: string): Promise<BdMandateDetailResponse> {
  return apiClient.post(`${projectUrl(projectId)}/conclusion/refresh`, detail);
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
