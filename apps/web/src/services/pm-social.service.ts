import {
  smAccountOptionsResponseSchema,
  smMandateDetailResponseSchema,
  smMandateListResponseSchema,
  type ApproveSmStrategyRequest,
  type AttachSmAccountRequest,
  type SmAccountOptionDto,
  type SmMandateDetailResponse,
  type SmMandateItemDto,
  type SmStrategyContent,
  type StartSmCampaignRequest,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

/** Social Media Manager AIgent (a department of PM HQ), addressed by project id. */
const BASE = '/pm-hq/social';
const projectUrl = (projectId: string) => `${BASE}/projects/${encodeURIComponent(projectId)}`;

export async function listMandates(signal?: AbortSignal): Promise<SmMandateItemDto[]> {
  return (
    await apiClient.get(`${BASE}/mandates`, {
      schema: smMandateListResponseSchema,
      signal: signal ?? null,
    })
  ).items;
}

/** Instagram accounts for this campaign (its own reservation does not count as busy). */
export async function listAccounts(
  projectId: string,
  signal?: AbortSignal,
): Promise<SmAccountOptionDto[]> {
  return (
    await apiClient.get(`${projectUrl(projectId)}/accounts`, {
      schema: smAccountOptionsResponseSchema,
      signal: signal ?? null,
    })
  ).items;
}

export async function getMandate(
  projectId: string,
  signal?: AbortSignal,
): Promise<SmMandateDetailResponse> {
  return apiClient.get(projectUrl(projectId), {
    schema: smMandateDetailResponseSchema,
    signal: signal ?? null,
  });
}

const post = (path: string, body?: unknown) =>
  apiClient.post(path, { body: body ?? {}, schema: smMandateDetailResponseSchema });

export const startCampaign = (projectId: string, input: StartSmCampaignRequest) =>
  post(`${projectUrl(projectId)}/start`, input);
export const attachAccount = (projectId: string, input: AttachSmAccountRequest) =>
  post(`${projectUrl(projectId)}/account`, input);
export const approveStrategy = (projectId: string, body: ApproveSmStrategyRequest = {}) =>
  post(`${projectUrl(projectId)}/strategy/approve`, body);
export const editStrategy = (projectId: string, content: SmStrategyContent) =>
  apiClient.put(`${projectUrl(projectId)}/strategy`, {
    body: { content },
    schema: smMandateDetailResponseSchema,
  });
export const reviseStrategy = (projectId: string, note: string) =>
  post(`${projectUrl(projectId)}/strategy/revise`, { note });
export const retryStrategy = (projectId: string) => post(`${projectUrl(projectId)}/strategy/retry`);
export const cancelCampaign = (projectId: string) => post(`${projectUrl(projectId)}/cancel`);
