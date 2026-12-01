import {
  pmDecisionCountResponseSchema,
  pmDecisionListResponseSchema,
  pmDraftResponseSchema,
  pmIdeaLinksResponseSchema,
  pmProjectDetailResponseSchema,
  pmProjectListResponseSchema,
  pmProjectResponseSchema,
  type ApprovePmCharterRequest,
  type ApprovePmDelegationRequest,
  type CreatePmProjectRequest,
  type PmDecisionDto,
  type PmDraftDto,
  type StartPmDraftRequest,
  type PmListFilter,
  type PmProjectDetailResponse,
  type PmProjectDto,
  type PmProjectSummaryDto,
  type UpdatePmOwnerTaskRequest,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

const BASE = '/pm-hq';
const projectUrl = (id: string) => `${BASE}/projects/${encodeURIComponent(id)}`;
const taskUrl = (id: string, taskId: string) =>
  `${projectUrl(id)}/tasks/${encodeURIComponent(taskId)}`;

export async function listProjects(
  filter: PmListFilter,
  options: { bankIdeaId?: string; signal?: AbortSignal } = {},
): Promise<PmProjectSummaryDto[]> {
  const query = new URLSearchParams({ filter });
  if (options.bankIdeaId) query.set('bankIdeaId', options.bankIdeaId);
  return (
    await apiClient.get(`${BASE}/projects?${query.toString()}`, {
      schema: pmProjectListResponseSchema,
      signal: options.signal ?? null,
    })
  ).items;
}

/** Projects per followed-up Bank Idea id. */
export async function getIdeaLinks(signal?: AbortSignal): Promise<Map<string, number>> {
  const { items } = await apiClient.get(`${BASE}/projects/idea-links`, {
    schema: pmIdeaLinksResponseSchema,
    signal: signal ?? null,
  });
  return new Map(items.map((item) => [item.bankIdeaId, item.projects]));
}

export async function getProject(
  id: string,
  signal?: AbortSignal,
): Promise<PmProjectDetailResponse> {
  return apiClient.get(projectUrl(id), {
    schema: pmProjectDetailResponseSchema,
    signal: signal ?? null,
  });
}

export async function createProject(input: CreatePmProjectRequest): Promise<PmProjectDto> {
  return (
    await apiClient.post(`${BASE}/projects`, { body: input, schema: pmProjectResponseSchema })
  ).project;
}

async function post(path: string, body?: unknown): Promise<PmProjectDto> {
  return (await apiClient.post(path, { body: body ?? {}, schema: pmProjectResponseSchema }))
    .project;
}

export const retryStep = (id: string) => post(`${projectUrl(id)}/retry`);
export const cancelProject = (id: string) => post(`${projectUrl(id)}/cancel`);
export const setArchived = (id: string, archived: boolean) =>
  post(`${projectUrl(id)}/${archived ? 'archive' : 'unarchive'}`);
export async function deleteProject(id: string): Promise<void> {
  await apiClient.delete(projectUrl(id));
}

export const approveCharter = (id: string, body: ApprovePmCharterRequest = {}) =>
  post(`${projectUrl(id)}/charter/approve`, body);
export const reviseCharter = (id: string, note: string) =>
  post(`${projectUrl(id)}/charter/revise`, { note });
export const approveDelegation = (id: string, body: ApprovePmDelegationRequest = {}) =>
  post(`${projectUrl(id)}/delegation/approve`, body);
export const reviseDelegation = (id: string, note: string) =>
  post(`${projectUrl(id)}/delegation/revise`, { note });

export const approveTask = (id: string, taskId: string) => post(`${taskUrl(id, taskId)}/approve`);
export const reviseTask = (id: string, taskId: string, note: string) =>
  post(`${taskUrl(id, taskId)}/revise`, { note });
export const retryTask = (id: string, taskId: string) => post(`${taskUrl(id, taskId)}/retry`);
export const cancelTask = (id: string, taskId: string) => post(`${taskUrl(id, taskId)}/cancel`);
export async function updateOwnerTask(
  id: string,
  taskId: string,
  input: UpdatePmOwnerTaskRequest,
): Promise<PmProjectDto> {
  return (
    await apiClient.patch(taskUrl(id, taskId), { body: input, schema: pmProjectResponseSchema })
  ).project;
}

export const startReport = (id: string) => post(`${projectUrl(id)}/report`);
export const approveReport = (id: string) => post(`${projectUrl(id)}/report/approve`);
export const reviseReport = (id: string, note: string) =>
  post(`${projectUrl(id)}/report/revise`, { note });
export const cancelReport = (id: string) => post(`${projectUrl(id)}/report/cancel`);

export async function listDecisions(
  status: 'open' | 'resolved',
  signal?: AbortSignal,
): Promise<PmDecisionDto[]> {
  return (
    await apiClient.get(`${BASE}/decisions?status=${status}`, {
      schema: pmDecisionListResponseSchema,
      signal: signal ?? null,
    })
  ).items;
}

export async function getDecisionCount(signal?: AbortSignal): Promise<number> {
  return (
    await apiClient.get(`${BASE}/decisions/count`, {
      schema: pmDecisionCountResponseSchema,
      signal: signal ?? null,
    })
  ).open;
}

// ---- Draft from a command ----

export async function startDraft(input: StartPmDraftRequest): Promise<PmDraftDto> {
  return (await apiClient.post(`${BASE}/drafts`, { body: input, schema: pmDraftResponseSchema }))
    .draft;
}

export async function getDraft(draftId: string, signal?: AbortSignal): Promise<PmDraftDto> {
  return (
    await apiClient.get(`${BASE}/drafts/${encodeURIComponent(draftId)}`, {
      schema: pmDraftResponseSchema,
      signal: signal ?? null,
    })
  ).draft;
}

export async function cancelDraft(draftId: string): Promise<void> {
  await apiClient.delete(`${BASE}/drafts/${encodeURIComponent(draftId)}`);
}
