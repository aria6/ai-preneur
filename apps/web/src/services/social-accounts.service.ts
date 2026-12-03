import {
  instagramAccountsResponseSchema,
  socialAccountListResponseSchema,
  socialAccountResponseSchema,
  type ConnectInstagramRequest,
  type InstagramAccountOption,
  type LookupInstagramAccountsRequest,
  type SocialAccountItemDto,
} from '@ai-preneur/shared';

import { apiClient } from './api-client';

/** Akun Sosial Media: the registry used by Publisher, Performance, Data Collection, PM HQ. */
const BASE = '/social/accounts';

export async function listAccounts(signal?: AbortSignal): Promise<SocialAccountItemDto[]> {
  return (
    await apiClient.get(BASE, { schema: socialAccountListResponseSchema, signal: signal ?? null })
  ).items;
}

export async function getAccount(id: string, signal?: AbortSignal): Promise<SocialAccountItemDto> {
  return (
    await apiClient.get(`${BASE}/${encodeURIComponent(id)}`, {
      schema: socialAccountResponseSchema,
      signal: signal ?? null,
    })
  ).account;
}

/** "Tes token": the Instagram accounts a token can publish to (nothing is stored). */
export async function lookupInstagram(accessToken: string): Promise<InstagramAccountOption[]> {
  return (
    await apiClient.post(`${BASE}/instagram/lookup`, {
      body: { accessToken } satisfies LookupInstagramAccountsRequest,
      schema: instagramAccountsResponseSchema,
    })
  ).accounts;
}

/** Adds the Instagram account, or gives an existing one its new token. */
export async function connectInstagram(
  accessToken: string,
  instagramAccountId?: string,
): Promise<SocialAccountItemDto> {
  const body: ConnectInstagramRequest = instagramAccountId
    ? { accessToken, instagramAccountId }
    : { accessToken };
  return (await apiClient.post(`${BASE}/instagram`, { body, schema: socialAccountResponseSchema }))
    .account;
}

export async function removeAccount(id: string): Promise<void> {
  await apiClient.delete(`${BASE}/${encodeURIComponent(id)}`);
}
