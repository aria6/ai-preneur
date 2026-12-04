import type { SmContentDto } from '@ai-preneur/shared';

import { Badge } from '../../../components/ui/feedback';
import { templateLabel } from './sm-ui';

const dayFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Jakarta',
});
const timeFormatter = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
});
const weekKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });

/** The campaign calendar, grouped per campaign week (week 1 starts at the first content). */
export function ContentCalendar({ items }: { items: SmContentDto[] }) {
  const first = items[0];
  if (!first) return null;
  const start = Date.parse(weekKey.format(new Date(first.scheduledAt)));
  const weeks = new Map<number, SmContentDto[]>();
  for (const item of items) {
    const day = Date.parse(weekKey.format(new Date(item.scheduledAt)));
    const week = Math.floor((day - start) / (7 * 86_400_000)) + 1;
    weeks.set(week, [...(weeks.get(week) ?? []), item]);
  }

  return (
    <div className="space-y-4">
      {[...weeks.entries()].map(([week, list]) => (
        <div key={week}>
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Minggu {week} · {list.length} konten
          </p>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {list.map((item) => {
              const at = new Date(item.scheduledAt);
              return (
                <li key={item.id} className="flex gap-3 p-3 text-sm">
                  <div className="w-16 shrink-0 text-center">
                    <p className="text-xs font-medium text-slate-500">{dayFormatter.format(at)}</p>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {timeFormatter.format(at)}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-medium text-slate-500">{item.ref}</span>
                      <Badge color="violet">{item.pillar}</Badge>
                      <Badge color="gray">{templateLabel(item.template)}</Badge>
                      {item.ownerEdited && <Badge color="amber">Diubah anda</Badge>}
                    </p>
                    <p className="font-medium text-slate-900">{item.title}</p>
                    <p className="text-slate-600">{item.summary}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
