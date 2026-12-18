import {
  adminAccountListResponseSchema,
  adminAccountResponseSchema,
  adminAutoResponseSchema,
  adminItemDetailResponseSchema,
  adminItemPageSchema,
  adminItemResponseSchema,
  adminSettingsResponseSchema,
  type AdminAccountDto,
  type AdminAutoResponse,
  type AdminItemDetailResponse,
  type AdminItemDto,
  type AdminItemKind,
  type AdminItemPageDto,
  type AdminSettings,
  type AdminTab,
  type UpdateAdminAutoRequest,
  type UpdateAdminSettingsRequest,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

/** Admin Sosmed AIgent — per account (Akun Sosial Media). */
const BASE = '/social/admin';
const accountUrl = (id: string) => `${BASE}/accounts/${encodeURIComponent(id)}`;
const itemUrl = (id: string) => `${BASE}/items/${encodeURIComponent(id)}`;

export async function listAdminAccounts(signal?: AbortSignal): Promise<AdminAccountDto[]> {
  return (
    await apiClient.get(`${BASE}/accounts`, {
      schema: adminAccountListResponseSchema,
      signal: signal ?? null,
    })
  ).items;
}

export async function getAdminAccount(id: string, signal?: AbortSignal): Promise<AdminAccountDto> {
  return (
    await apiClient.get(accountUrl(id), {
      schema: adminAccountResponseSchema,
      signal: signal ?? null,
    })
  ).account;
}

export async function setAdminEnabled(id: string, enabled: boolean): Promise<AdminAccountDto> {
  return (
    await apiClient.put(`${accountUrl(id)}/enabled`, {
      body: { enabled },
      schema: adminAccountResponseSchema,
    })
  ).account;
}

export async function saveAdminNotes(id: string, notes: string): Promise<AdminAccountDto> {
  return (
    await apiClient.put(`${accountUrl(id)}/notes`, {
      body: { notes },
      schema: adminAccountResponseSchema,
    })
  ).account;
}

export async function draftAdminNotes(id: string): Promise<AdminAccountDto> {
  return (
    await apiClient.post(`${accountUrl(id)}/notes/draft`, { schema: adminAccountResponseSchema })
  ).account;
}

export async function pullAdminNow(id: string): Promise<AdminAccountDto> {
  return (await apiClient.post(`${accountUrl(id)}/pull`, { schema: adminAccountResponseSchema }))
    .account;
}

export async function listAdminItems(
  id: string,
  params: { tab: AdminTab; kind?: AdminItemKind | undefined; page: number; signal?: AbortSignal },
): Promise<AdminItemPageDto> {
  const query = new URLSearchParams({ tab: params.tab, page: String(params.page) });
  if (params.kind) query.set('kind', params.kind);
  return apiClient.get(`${accountUrl(id)}/items?${query.toString()}`, {
    schema: adminItemPageSchema,
    signal: params.signal ?? null,
  });
}

export async function getAdminItem(
  id: string,
  signal?: AbortSignal,
): Promise<AdminItemDetailResponse> {
  return apiClient.get(itemUrl(id), {
    schema: adminItemDetailResponseSchema,
    signal: signal ?? null,
  });
}

async function itemAction(id: string, action: string, body?: unknown): Promise<AdminItemDto> {
  return (
    await apiClient.post(`${itemUrl(id)}/${action}`, {
      ...(body === undefined ? {} : { body }),
      schema: adminItemResponseSchema,
    })
  ).item;
}

export const approveAdminItem = (id: string, text: string, sendNow = false) =>
  itemAction(id, 'approve', sendNow ? { text, sendNow } : { text });
export const sendAdminItemNow = (id: string) => itemAction(id, 'send-now');
export const skipAdminItem = (id: string) => itemAction(id, 'skip');
export const redraftAdminItem = (id: string, note: string) =>
  itemAction(id, 'redraft', note ? { note } : {});
export const unapproveAdminItem = (id: string) => itemAction(id, 'unapprove');

export async function getAdminSettings(signal?: AbortSignal): Promise<AdminSettings> {
  return (
    await apiClient.get(`${BASE}/settings`, {
      schema: adminSettingsResponseSchema,
      signal: signal ?? null,
    })
  ).settings;
}

export async function updateAdminSettings(
  input: UpdateAdminSettingsRequest,
): Promise<AdminSettings> {
  return (
    await apiClient.put(`${BASE}/settings`, { body: input, schema: adminSettingsResponseSchema })
  ).settings;
}

export async function getAdminAuto(id: string, signal?: AbortSignal): Promise<AdminAutoResponse> {
  return apiClient.get(`${accountUrl(id)}/auto`, {
    schema: adminAutoResponseSchema,
    signal: signal ?? null,
  });
}

export async function updateAdminAuto(
  id: string,
  input: UpdateAdminAutoRequest,
): Promise<AdminAutoResponse> {
  return apiClient.put(`${accountUrl(id)}/auto`, { body: input, schema: adminAutoResponseSchema });
}
