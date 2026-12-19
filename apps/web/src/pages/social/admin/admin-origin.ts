import { useSearchParams } from 'react-router';

/** Query parameter carrying the page Admin Sosmed was opened from (e.g. a campaign). */
export const ORIGIN_PARAM = 'from';

/** Pages that may send the owner here and get them back (no open redirects). */
const ORIGINS = [{ prefix: '/social/manager/', label: 'Social Media Manager AIgent' }] as const;

/**
 * Where "Kembali" goes on the Admin Sosmed account pages: the campaign page it was opened from,
 * or the Admin Sosmed list. `suffix` keeps the origin on links between those pages.
 */
export function useAdminOrigin(): { backTo: string; backLabel: string; suffix: string } {
  const [params] = useSearchParams();
  const raw = params.get(ORIGIN_PARAM);
  const origin =
    raw && /^\/[\w\-/]+$/.test(raw) ? ORIGINS.find((o) => raw.startsWith(o.prefix)) : undefined;
  if (!origin || !raw)
    return { backTo: '/social/admin', backLabel: 'Admin Sosmed AIgent', suffix: '' };
  return {
    backTo: raw,
    backLabel: origin.label,
    suffix: `?${new URLSearchParams({ [ORIGIN_PARAM]: raw }).toString()}`,
  };
}
