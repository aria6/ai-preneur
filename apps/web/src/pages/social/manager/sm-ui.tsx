import {
  SM_CAMPAIGN_STATUS_LABELS,
  SM_TEMPLATE_INFO,
  type SmCampaignStatus,
  type SmTemplate,
} from '@ai-preneur/shared';

import { Badge } from '../../../components/ui/feedback';

type BadgeColor = 'gray' | 'green' | 'red' | 'amber' | 'violet';

const CAMPAIGN_STATUS_COLORS: Record<SmCampaignStatus, BadgeColor> = {
  strategy_drafting: 'violet',
  strategy_review: 'amber',
  waiting_account: 'amber',
  running: 'green',
  completed: 'gray',
  cancelled: 'red',
};

/** Campaign status; no campaign yet = the mandate waits to be started. */
export function CampaignStatusBadge({ status }: { status: SmCampaignStatus | null }) {
  if (!status) return <Badge color="amber">Belum dimulai</Badge>;
  return <Badge color={CAMPAIGN_STATUS_COLORS[status]}>{SM_CAMPAIGN_STATUS_LABELS[status]}</Badge>;
}

export const templateLabel = (template: SmTemplate) => SM_TEMPLATE_INFO[template].label;

const dayFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const longDayFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Calendar date of campaign day N ("Sen, 8 Des"); dates are WIB calendar days. */
export function campaignDayDate(startDate: string, day: number): string {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  if (Number.isNaN(start)) return `Hari ke-${day}`;
  return dayFormatter.format(new Date(start + (day - 1) * 86_400_000));
}

export function formatDay(isoDay: string): string {
  const time = Date.parse(`${isoDay}T00:00:00Z`);
  return Number.isNaN(time) ? isoDay : longDayFormatter.format(new Date(time));
}

/** Tomorrow in Asia/Jakarta (YYYY-MM-DD): the earliest start date. */
export function tomorrowWib(): string {
  return new Date(Date.now() + 7 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
}

/** A date a week from today (WIB): the suggested start (production runs a week ahead). */
export function nextWeekWib(): string {
  return new Date(Date.now() + 7 * 3_600_000 + 7 * 86_400_000).toISOString().slice(0, 10);
}

const wibFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});

export function formatWib(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : `${wibFormatter.format(date)} WIB`;
}
