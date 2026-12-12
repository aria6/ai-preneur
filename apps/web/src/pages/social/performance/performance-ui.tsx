const numberFormat = new Intl.NumberFormat('id-ID');
const percentFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

/** "1.234" or "—" when Instagram returned nothing. */
export function formatMetric(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : numberFormat.format(value);
}

export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${percentFormat.format(value)}%`;
}

/** Milliseconds → "12,3 dtk" / "4 mnt 05 dtk". */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  const seconds = ms / 1000;
  if (seconds < 60) return `${percentFormat.format(seconds)} dtk`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} mnt ${String(Math.round(seconds % 60)).padStart(2, '0')} dtk`;
}
