import {
  PM_CRITERION_STATUS_LABELS,
  PM_VERDICT_LABELS,
  type PmReportContent,
  type PmReportDto,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert, Badge } from '../../components/ui/feedback';
import { Icon } from '../../components/ui/Icon';
import { Markdown } from '../../components/ui/Markdown';
import { VersionTabs } from './charter-panel';
import { ReviseForm } from './pm-ui';

const VERDICT_COLORS = { go: 'green', pivot: 'amber', kill: 'red' } as const;
const CRITERION_COLORS = { met: 'green', not_met: 'red', unclear: 'gray' } as const;

export function ReportSummary({ content }: { content: PmReportContent }) {
  return (
    <div className="space-y-3">
      {content.verdict && (
        <Badge color={VERDICT_COLORS[content.verdict]}>{PM_VERDICT_LABELS[content.verdict]}</Badge>
      )}
      <p className="text-sm whitespace-pre-line text-slate-800">{content.answer}</p>
    </div>
  );
}

export function ReportView({ content }: { content: PmReportContent }) {
  return (
    <div className="space-y-5">
      <ReportSummary content={content} />
      {content.criteria.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Ukuran sukses</h3>
          <ul className="space-y-2">
            {content.criteria.map((item, index) => (
              <li key={index} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-800">{item.metric}</span>
                  <Badge color={CRITERION_COLORS[item.status]}>
                    {PM_CRITERION_STATUS_LABELS[item.status]}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500">Target: {item.target || '—'}</p>
                <p className="text-slate-700">Hasil: {item.actual || '—'}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {content.content && (
        <section>
          <h3 className="text-sm font-semibold text-slate-900">Temuan</h3>
          <Markdown text={content.content} />
        </section>
      )}
      {content.nextSteps.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Langkah berikutnya</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
            {content.nextSteps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

export function ReportPanel({
  reports,
  canReview,
  busy,
  onApprove,
  onRevise,
  onBackToRunning,
}: {
  reports: PmReportDto[];
  canReview: boolean;
  busy: boolean;
  onApprove: () => void;
  onRevise: (note: string) => void;
  onBackToRunning: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revising, setRevising] = useState(false);
  const selected = reports.find((r) => r.id === selectedId) ?? reports[0];
  if (!selected) return <p className="text-sm text-slate-500">Laporan akhir belum disusun.</p>;
  const reviewable = canReview && selected.status === 'pending';

  return (
    <div className="space-y-4">
      <VersionTabs items={reports} selectedId={selected.id} onSelect={setSelectedId} />
      {selected.revisionNote && (
        <Alert variant="info">Menjawab catatan revisi: “{selected.revisionNote}”</Alert>
      )}
      <ReportView content={selected.content} />
      {reviewable &&
        (revising ? (
          <ReviseForm busy={busy} onSubmit={onRevise} onCancel={() => setRevising(false)} />
        ) : (
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-500">
              Menyetujui laporan = project selesai. “Kembali ke eksekusi” kalau masih ada kerja yang
              perlu diselesaikan dulu.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={onBackToRunning} disabled={busy}>
                Kembali ke eksekusi
              </Button>
              <Button variant="secondary" onClick={() => setRevising(true)} disabled={busy}>
                <Icon name="refresh" className="size-4" /> Minta revisi AI
              </Button>
              <Button onClick={onApprove} loading={busy}>
                <Icon name="check" className="size-4" /> Setujui & selesaikan project
              </Button>
            </div>
          </div>
        ))}
    </div>
  );
}
