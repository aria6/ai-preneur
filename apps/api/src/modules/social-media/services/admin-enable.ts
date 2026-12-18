import type { SmAdminProfileRow } from '@ai-preneur/database';

import type { AdminRepository } from '../repositories/admin.repository.js';

/**
 * Switches Admin Sosmed on for an account (Mode Otomatis untouched): a fresh start, so only
 * comments/DMs from now (minus the backlog window) count, and an empty Catatan Akun is
 * queued for its AI draft. Returns false when it was already on.
 */
export async function switchAdminOn(
  repo: AdminRepository,
  accountId: string,
): Promise<{ switched: boolean; profile: SmAdminProfileRow }> {
  const profile = await repo.ensureProfile(accountId);
  if (profile.enabled) return { switched: false, profile };
  const updated = await repo.updateProfile(accountId, {
    enabled: true,
    enabledAt: new Date(),
    lastPullError: null,
    ...(profile.notes.trim() === '' && profile.notesStatus === 'idle'
      ? { notesStatus: 'queued' as const, notesError: null }
      : {}),
  });
  return { switched: true, profile: updated };
}
