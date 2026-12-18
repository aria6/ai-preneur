import type { AdminItemDto, AdminItemStatus, AdminLabel, AdminTab } from '@ai-preneur/shared';

import { Badge } from '../../../components/ui/feedback';

export const TAB_LABELS: Record<AdminTab, string> = {
  review: 'Kotak masuk',
  not_needed: 'Tidak perlu dibalas',
  scheduled: 'Terjadwal',
  done: 'Selesai',
};

const LABELS: Record<
  AdminLabel,
  { text: string; color: 'gray' | 'green' | 'red' | 'amber' | 'violet' }
> = {
  lead: { text: 'Minat beli', color: 'green' },
  complaint: { text: 'Keluhan', color: 'red' },
  question: { text: 'Pertanyaan', color: 'violet' },
  praise: { text: 'Pujian', color: 'gray' },
  spam: { text: 'Spam', color: 'gray' },
  other: { text: 'Lainnya', color: 'gray' },
};

export function LabelBadge({ label }: { label: AdminLabel | null }) {
  if (!label) return null;
  return <Badge color={LABELS[label].color}>{LABELS[label].text}</Badge>;
}

const STATUSES: Record<
  AdminItemStatus,
  { text: string; color: 'gray' | 'green' | 'red' | 'amber' | 'violet' }
> = {
  pending: { text: 'Menunggu AI', color: 'gray' },
  drafting: { text: 'AI menulis draf', color: 'violet' },
  review: { text: 'Siap direview', color: 'violet' },
  needs_owner: { text: 'Perlu jawaban Anda', color: 'amber' },
  not_needed: { text: 'Tidak perlu dibalas', color: 'gray' },
  approved: { text: 'Terjadwal', color: 'violet' },
  sending: { text: 'Mengirim', color: 'violet' },
  sent: { text: 'Terkirim', color: 'green' },
  skipped: { text: 'Dilewati', color: 'gray' },
  failed: { text: 'Gagal', color: 'red' },
  expired: { text: 'Lewat 24 jam', color: 'gray' },
};

export function StatusBadge({ status }: { status: AdminItemStatus }) {
  return <Badge color={STATUSES[status].color}>{STATUSES[status].text}</Badge>;
}

export function KindBadge({ kind }: { kind: AdminItemDto['kind'] }) {
  return <Badge>{kind === 'dm' ? 'DM' : 'Komentar'}</Badge>;
}

/** "sisa 5 jam" / "sisa 20 menit" until a DM can no longer be answered. */
export function deadlineText(deadline: string | null, now = Date.now()): string | null {
  if (!deadline) return null;
  const minutes = Math.floor((Date.parse(deadline) - now) / 60_000);
  if (minutes <= 0) return 'batas 24 jam lewat';
  if (minutes < 60) return `sisa ${minutes} menit untuk membalas`;
  return `sisa ${Math.floor(minutes / 60)} jam untuk membalas`;
}

/** "sekitar 14.32" for a planned send time. */
export function timeOfDay(iso: string | null): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(iso));
}

/** Statuses the AI is still working on: the page refreshes while any is shown. */
export const IN_PROGRESS: readonly AdminItemStatus[] = [
  'pending',
  'drafting',
  'approved',
  'sending',
];
