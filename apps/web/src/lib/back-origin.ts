import { useSearchParams } from 'react-router';

/** Query parameter carrying the page a detail page was opened from (e.g. a campaign). */
export const ORIGIN_PARAM = 'from';

/** Pages that may send the owner elsewhere and get them back (no open redirects). */
const ORIGINS = [
  { prefix: '/social/manager/', label: 'Social Media Manager AIgent' },
  { prefix: '/social/accounts', label: 'Akun Sosial Media' },
  { prefix: '/bd/manager/', label: 'Cek Proyeksi' },
  { prefix: '/bank-idea/', label: 'Ide di Bank Idea' },
] as const;

/** `path` opened from `origin`: its "Kembali" returns to `origin`. */
export function withOrigin(path: string, origin: string): string {
  return `${path}?${new URLSearchParams({ [ORIGIN_PARAM]: origin }).toString()}`;
}

/**
 * Where "Kembali" goes: the page given in `?from=` when it is a known origin, otherwise
 * `fallback`. `suffix` keeps the origin on links between related pages.
 */
export function useBackOrigin(fallback: { to: string; label: string }): {
  backTo: string;
  backLabel: string;
  suffix: string;
} {
  const [params] = useSearchParams();
  const raw = params.get(ORIGIN_PARAM);
  const origin =
    raw && /^\/[\w\-/]+$/.test(raw) ? ORIGINS.find((o) => raw.startsWith(o.prefix)) : undefined;
  if (!origin || !raw) return { backTo: fallback.to, backLabel: fallback.label, suffix: '' };
  return {
    backTo: raw,
    backLabel: origin.label,
    suffix: `?${new URLSearchParams({ [ORIGIN_PARAM]: raw }).toString()}`,
  };
}
