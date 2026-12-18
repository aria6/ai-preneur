import type { AdminSettings } from '@ai-preneur/shared';

import type { AdminRepository } from '../repositories/admin.repository.js';

/** Western Indonesia Time has no daylight saving: a fixed UTC+7. */
const WIB_OFFSET_MS = 7 * 3_600_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** Replies held for the morning are spread over the first minutes of the active hours. */
const MORNING_SPREAD_MINUTES = 30;

/** Random whole minutes in [min, max]. */
export function randomMinutes(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Midnight (WIB) of the day `date` falls on. */
export function startOfDayWib(date: Date): Date {
  const local = date.getTime() + WIB_OFFSET_MS;
  return new Date(local - (local % (24 * HOUR_MS)) - WIB_OFFSET_MS);
}

/**
 * `date` if its WIB hour is within [start, end); otherwise the next start of the active
 * hours (later today, or tomorrow), a few random minutes in.
 */
export function fitActiveHours(date: Date, startHour: number, endHour: number): Date {
  const dayStart = startOfDayWib(date);
  const hour = (date.getTime() - dayStart.getTime()) / HOUR_MS;
  if (hour >= startHour && hour < endHour) return date;
  const nextDay = hour >= endHour ? 24 * HOUR_MS : 0;
  return new Date(
    dayStart.getTime() +
      nextDay +
      startHour * HOUR_MS +
      randomMinutes(1, MORNING_SPREAD_MINUTES) * MINUTE_MS,
  );
}

/** When the account's next reply may go out: after its last planned send, plus a random gap. */
export async function nextSendSlot(
  repo: AdminRepository,
  accountId: string,
  settings: AdminSettings,
  now = Date.now(),
): Promise<Date> {
  const last = (await repo.lastSendSlot(accountId))?.getTime() ?? 0;
  return new Date(
    Math.max(now, last) +
      randomMinutes(settings.sendGapMinMinutes, settings.sendGapMaxMinutes) * MINUTE_MS,
  );
}
