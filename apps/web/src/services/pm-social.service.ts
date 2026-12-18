import {
  smAccountOptionsResponseSchema,
  smMandateDetailResponseSchema,
  smMandateListResponseSchema,
  smVoiceListResponseSchema,
  type ApproveSmStrategyRequest,
  type AttachSmAccountRequest,
  type SmAccountOptionDto,
  type SmMandateDetailResponse,
  type SmMandateItemDto,
  type SmStrategyContent,
  type SmApproveContentRequest,
  type SmTemplate,
  type SmVideoRecipe,
  type SmVoiceDto,
  type SmVoicePreviewRequest,
  type SmVideoSettings,
  type SmVisualStyle,
  type SmVoiceSettings,
  type StartSmCampaignRequest,
} from '@ai-preneur/shared';

import { apiClient, apiUrl, postForBlob } from './api-client';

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
export const retryProduce = (projectId: string) => post(`${projectUrl(projectId)}/produce/retry`);
export const cancelCampaign = (projectId: string) => post(`${projectUrl(projectId)}/cancel`);

// ---- Voice & samples ----

export async function listVoices(signal?: AbortSignal): Promise<SmVoiceDto[]> {
  return (
    await apiClient.get(`${BASE}/voices`, {
      schema: smVoiceListResponseSchema,
      signal: signal ?? null,
    })
  ).items;
}

export const previewVoice = (input: SmVoicePreviewRequest) =>
  postForBlob(`${BASE}/voices/preview`, input);

export const setVoice = (projectId: string, settings: SmVoiceSettings) =>
  apiClient.put(`${projectUrl(projectId)}/voice`, {
    body: settings,
    schema: smMandateDetailResponseSchema,
  });

export const setVideoSettings = (projectId: string, settings: SmVideoSettings) =>
  apiClient.put(`${projectUrl(projectId)}/video-settings`, {
    body: settings,
    schema: smMandateDetailResponseSchema,
  });

export const requestThemes = (projectId: string, direction: string) =>
  post(`${projectUrl(projectId)}/themes`, direction.trim() ? { direction: direction.trim() } : {});

export const deleteTheme = (projectId: string, themeId: string) =>
  apiClient.delete(`${projectUrl(projectId)}/themes/${encodeURIComponent(themeId)}`, {
    schema: smMandateDetailResponseSchema,
  });

export const requestSample = (
  projectId: string,
  template: SmTemplate,
  visualStyle: SmVisualStyle,
) => post(`${projectUrl(projectId)}/samples`, { template, visualStyle });

export const renderUrl = (renderId: string, file: 'video' | 'thumbnail') =>
  apiUrl(`${BASE}/renders/${encodeURIComponent(renderId)}/${file}`);

// ---- Content review ----

const contentUrl = (projectId: string, contentId: string) =>
  `${projectUrl(projectId)}/contents/${encodeURIComponent(contentId)}`;

export const approveContent = (
  projectId: string,
  contentId: string,
  edits: SmApproveContentRequest = {},
) => post(`${contentUrl(projectId, contentId)}/approve`, edits);

export const editContentRecipe = (projectId: string, contentId: string, recipe: SmVideoRecipe) =>
  apiClient.put(`${contentUrl(projectId, contentId)}/recipe`, {
    body: { recipe },
    schema: smMandateDetailResponseSchema,
  });

export const produceContentNow = (projectId: string, contentId: string) =>
  post(`${contentUrl(projectId, contentId)}/produce`);

export const reviseContent = (projectId: string, contentId: string, note: string) =>
  post(`${contentUrl(projectId, contentId)}/revise`, { note });

/** "Tulis ulang adegan": one screen's animation written again by the Sutradara Adegan. */
export const rewriteScene = (projectId: string, contentId: string, screen: number, note: string) =>
  post(`${contentUrl(projectId, contentId)}/rewrite-scene`, { screen, note });

export const rescheduleContent = (projectId: string, contentId: string, scheduledAt: string) =>
  post(`${contentUrl(projectId, contentId)}/reschedule`, { scheduledAt });

export const cancelContent = (projectId: string, contentId: string) =>
  post(`${contentUrl(projectId, contentId)}/cancel`);
