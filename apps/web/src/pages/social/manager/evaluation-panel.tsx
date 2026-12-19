import {
  SM_AUDIENCE_LABEL_NAMES,
  SM_AUDIENCE_LABELS,
  type SmAudienceSummary,
  type SmEvaluationDto,
} from '@ai-preneur/shared';
import { useState } from 'react';

import { Badge, Card } from '../../../components/ui/feedback';
import { Icon } from '../../../components/ui/Icon';
import { formatDay } from './sm-ui';

const number = (value: number | null) =>
  value === null ? '–' : new Intl.NumberFormat('id-ID').format(value);

const KPI_TEXT = { met: 'Tercapai', not_met: 'Belum', unclear: 'Belum jelas' } as const;
const KPI_COLOR = { met: 'green', not_met: 'red', unclear: 'gray' } as const;

/** Suara audiens: what Admin Sosmed saw on the account in the period. */
function AudienceSection({ audience }: { audience: SmAudienceSummary }) {
  return (
    <div>
      <p className="mb-1 font-semibold text-slate-800">Suara audiens</p>
      {audience.enabled ? (
        <>
          <p className="mb-2 text-xs text-slate-500">
            {number(audience.comments)} komentar · {number(audience.dms)} DM ·{' '}
            {number(audience.replied)} dibalas · {number(audience.waiting)} menunggu keputusan anda
          </p>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {SM_AUDIENCE_LABELS.filter((label) => audience.byLabel[label] > 0).map((label) => (
              <Badge key={label} color="gray">
                {SM_AUDIENCE_LABEL_NAMES[label]} {number(audience.byLabel[label])}
              </Badge>
            ))}
            {(audience.unsorted ?? 0) > 0 && (
              <Badge color="gray">Belum dipilah {number(audience.unsorted ?? 0)}</Badge>
            )}
          </div>
          {audience.highlights.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
              {audience.highlights.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-500">Belum ada pertanyaan atau keluhan yang menonjol.</p>
          )}
        </>
      ) : (
        <p className="text-slate-500">Admin Sosmed belum aktif untuk akun ini.</p>
      )}
    </div>
  );
}

function Evaluation({ evaluation, open }: { evaluation: SmEvaluationDto; open: boolean }) {
  const [expanded, setExpanded] = useState(open);
  const { content } = evaluation;
  return (
    <li className="rounded-lg border border-slate-200">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 p-3 text-left"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-900">
            {content.final ? 'Laporan akhir ke HQ' : `Evaluasi minggu ${content.week}`}
          </span>
          <span className="text-xs text-slate-500">
            {formatDay(content.periodStart)} – {formatDay(content.periodEnd)}
          </span>
          {content.final && <Badge color="violet">Laporan departemen</Badge>}
        </span>
        <Icon name={expanded ? 'chevronUp' : 'chevronDown'} className="size-4 text-slate-400" />
      </button>
      {expanded && (
        <div className="space-y-4 border-t border-slate-100 p-3 text-sm">
          <p className="whitespace-pre-line text-slate-700">{content.summary}</p>
          {content.posts.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Konten</th>
                    {['Views', 'Reach', 'Like', 'Komentar', 'Share', 'Simpan'].map((label) => (
                      <th key={label} className="py-1 pr-3 text-right font-medium">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {content.posts.map((post) => (
                    <tr key={post.ref}>
                      <td className="py-1.5 pr-3">
                        {post.url ? (
                          <a
                            href={post.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary-700 hover:underline"
                          >
                            {post.ref} · {post.title}
                          </a>
                        ) : (
                          `${post.ref} · ${post.title}`
                        )}
                      </td>
                      {[
                        post.views,
                        post.reach,
                        post.likes,
                        post.comments,
                        post.shares,
                        post.saved,
                      ].map((value, index) => (
                        // oxlint-disable-next-line react/no-array-index-key -- fixed columns
                        <td key={index} className="py-1.5 pr-3 text-right tabular-nums">
                          {number(value)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {content.kpis.length > 0 && (
            <ul className="space-y-1">
              {content.kpis.map((kpi) => (
                <li key={kpi.metric} className="flex flex-wrap items-center gap-2">
                  <Badge color={KPI_COLOR[kpi.status]}>{KPI_TEXT[kpi.status]}</Badge>
                  <span className="text-slate-800">{kpi.metric}</span>
                  <span className="text-xs text-slate-500">
                    target {kpi.target} · hasil {kpi.actual}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {content.audience && <AudienceSection audience={content.audience} />}
          {content.learnings.length > 0 && (
            <div>
              <p className="mb-1 font-semibold text-slate-800">Pelajaran</p>
              <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
                {content.learnings.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {content.recommendations.length > 0 && (
            <div>
              <p className="mb-1 font-semibold text-slate-800">
                {content.final ? 'Langkah berikutnya' : 'Diterapkan di naskah minggu depan'}
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
                {content.recommendations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function EvaluationPanel({ evaluations }: { evaluations: SmEvaluationDto[] }) {
  if (evaluations.length === 0) return null;
  return (
    <Card className="p-4">
      <h2 className="font-semibold text-slate-900">Evaluasi</h2>
      <p className="mb-3 text-sm text-slate-500">
        Ditulis sehari setelah setiap minggu campaign berakhir, dari angka Instagram dan komentar/DM
        yang ditangani Admin Sosmed. Rekomendasinya dipakai Creator untuk naskah berikutnya;
        evaluasi terakhir menjadi laporan ke PM HQ.
      </p>
      <ul className="space-y-2">
        {evaluations.map((evaluation, index) => (
          <Evaluation key={evaluation.id} evaluation={evaluation} open={index === 0} />
        ))}
      </ul>
    </Card>
  );
}
