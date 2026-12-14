import type { SmContentDto, SmMandateDetailResponse } from '@ai-preneur/shared';

/** Where a content being produced (script → animation) stands, in plain words. */
export interface ProductionStatus {
  tone: 'busy' | 'waiting' | 'failed' | 'paused';
  text: string;
  /** Extra line (elapsed time, auto-retry time). */
  detail: string | null;
  /** Show "Coba lagi sekarang". */
  canRetry: boolean;
}

const timeFormatter = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});

/** Script written, its animation not yet (the Sutradara Adegan's turn). */
const directing = (content: SmContentDto) =>
  content.recipe !== null && content.revisionNote === null;

/** Same order the server works in: "Produksi sekarang" first, then by date. */
function directingQueue(contents: SmContentDto[]): SmContentDto[] {
  return contents
    .filter((item) => item.status === 'scripting' && directing(item))
    .toSorted(
      (a, b) =>
        Number(b.rushRequested) - Number(a.rushRequested) ||
        a.scheduledAt.localeCompare(b.scheduledAt),
    );
}

export function productionStatus(
  content: SmContentDto,
  detail: SmMandateDetailResponse,
  now = Date.now(),
): ProductionStatus | null {
  if (content.status !== 'scripting') return null;
  const animation = directing(content);
  const step = animation ? 'animasi' : 'naskah';
  if (detail.campaign?.status !== 'running')
    return {
      tone: 'paused',
      text: `Campaign tidak berjalan — ${step} dibuat setelah campaign berjalan lagi.`,
      detail: null,
      canRetry: false,
    };
  const job = detail.activeJob;
  if (job?.kind === 'sm_produce' && job.status === 'running') {
    const minutes = job.startedAt
      ? Math.max(0, Math.floor((now - Date.parse(job.startedAt)) / 60_000))
      : 0;
    const elapsed = `Berjalan ${minutes < 1 ? '< 1' : minutes} menit`;
    if (job.contentId === content.id || (!job.contentId && !animation))
      return {
        tone: 'busy',
        text:
          job.progress ??
          (animation ? 'Sutradara Adegan sedang bekerja…' : 'Creator sedang menulis naskah…'),
        detail: elapsed,
        canRetry: false,
      };
  }
  if (job?.kind === 'sm_produce' && job.status === 'queued')
    return {
      tone: 'waiting',
      text:
        job.queuePosition > 1
          ? `Antrean AI ke-${job.queuePosition} (ada proses AI lain yang sedang jalan)`
          : 'Segera dimulai…',
      detail: null,
      canRetry: false,
    };
  if (job && job.kind !== 'sm_produce')
    return {
      tone: 'waiting',
      text: 'Menunggu proses AI lain di campaign ini selesai…',
      detail: null,
      canRetry: false,
    };
  const failure = detail.failure?.kind === 'sm_produce' ? detail.failure : null;
  if (!job && failure)
    return {
      tone: 'failed',
      text: `Gagal: ${failure.message}`,
      detail: failure.retryAt
        ? `Dicoba lagi otomatis sekitar pukul ${timeFormatter.format(new Date(failure.retryAt))} WIB.`
        : null,
      canRetry: true,
    };
  if (animation) {
    const queue = directingQueue(detail.contents);
    const place = queue.findIndex((item) => item.id === content.id) + 1;
    const busyElsewhere = job?.kind === 'sm_produce' && job.status === 'running';
    return {
      tone: 'waiting',
      text:
        queue.length > 1 && place > 0
          ? `Menunggu giliran: video ke-${place} dari ${queue.length} yang menunggu animasi`
          : busyElsewhere
            ? 'Menunggu giliran: AI sedang mengerjakan konten lain'
            : 'Naskah selesai, menunggu Sutradara Adegan mulai…',
      detail: 'Animasi dibuat satu video per giliran (biasanya 5–20 menit per video).',
      canRetry: false,
    };
  }
  const what = content.revisionNote ? 'merevisi naskah' : 'menulis naskah';
  return {
    tone: 'waiting',
    text:
      job?.status === 'running'
        ? `Menunggu giliran Creator ${what}…`
        : `Menunggu Creator mulai ${what}…`,
    detail: null,
    canRetry: false,
  };
}
