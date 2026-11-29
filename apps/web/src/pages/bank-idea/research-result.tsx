import {
  BANK_IDEA_CONFIDENCE_LABELS,
  BANK_IDEA_FOCUS_SEGMENT_MAX_LENGTH,
  BANK_IDEA_LABEL_TEXT,
  BANK_IDEA_MARKET_SCOPE_LABELS,
  BANK_IDEA_RUBRIC,
  BANK_IDEA_RED_FLAG_MAX,
  BANK_IDEA_SCREENING_DEFINITIONS,
  bankIdeaSegmentKey,
  type BankIdeaConfidence,
  type BankIdeaDimensionResult,
  type BankIdeaRunDto,
  type BankIdeaResearchResult,
  type BankIdeaTargetSegment,
} from '@ai-preneur/shared';
import { useState, type ReactNode } from 'react';

import { Button } from '../../components/ui/Button';
import { Alert, Badge, Card } from '../../components/ui/feedback';
import { TextField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { cn } from '../../lib/cn';
import { formatDateTime } from '../../lib/format';
import { LABEL_STYLES, ScoreCircle } from './bank-idea-ui';

const DIMENSIONS = new Map(BANK_IDEA_RUBRIC.map((d) => [d.key, d]));
const CRITERIA = new Map(
  BANK_IDEA_RUBRIC.flatMap((d) => d.criteria.map((c) => [c.key, c] as const)),
);

const CONFIDENCE_COLOR: Record<BankIdeaConfidence, 'red' | 'amber' | 'green'> = {
  low: 'red',
  medium: 'amber',
  high: 'green',
};

function barColor(score: number): string {
  if (score <= BANK_IDEA_RED_FLAG_MAX) return 'bg-red-500';
  if (score < 5) return 'bg-amber-500';
  if (score < 7.5) return 'bg-sky-500';
  return 'bg-emerald-500';
}

function ScoreBar({ score }: { score: number }) {
  return (
    <div className="h-2 w-full rounded-full bg-slate-100" aria-hidden="true">
      <div
        className={cn('h-2 rounded-full', barColor(score))}
        style={{ width: `${score * 10}%` }}
      />
    </div>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="inline-flex items-center gap-1 text-primary-700 hover:underline"
    >
      {children}
      <Icon name="external" className="size-3 shrink-0" />
    </a>
  );
}

function DimensionCard({ dimension }: { dimension: BankIdeaDimensionResult }) {
  const definition = DIMENSIONS.get(dimension.key);
  return (
    <div
      id={`dimensi-${dimension.key}`}
      className="scroll-mt-4 rounded-xl border border-slate-200 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">{definition?.label ?? dimension.key}</h3>
          <p className="text-xs text-slate-500">Bobot {dimension.weight}%</p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold text-slate-900 tabular-nums">
            {dimension.score.toLocaleString('id-ID')}
            <span className="text-sm font-normal text-slate-400">/10</span>
          </p>
          {dimension.redFlag && <Badge color="red">Red flag</Badge>}
        </div>
      </div>
      <div className="mt-2">
        <ScoreBar score={dimension.score} />
      </div>

      <ul className="mt-4 space-y-4 border-t border-slate-100 pt-4">
        {dimension.criteria.map((criterion) => {
          const info = CRITERIA.get(criterion.key);
          return (
            <li key={criterion.key}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-800">{info?.label ?? criterion.key}</p>
                <div className="flex items-center gap-2">
                  <Badge color={CONFIDENCE_COLOR[criterion.confidence]}>
                    Keyakinan {BANK_IDEA_CONFIDENCE_LABELS[criterion.confidence].toLowerCase()}
                  </Badge>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">
                    {criterion.score}/10
                  </span>
                </div>
              </div>
              <div className="mt-1.5">
                <ScoreBar score={criterion.score} />
              </div>
              <p className="mt-2 text-sm whitespace-pre-line text-slate-600">{criterion.reason}</p>
              {criterion.sources.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-xs">
                  {criterion.sources.map((source) => (
                    <li key={source.url} className="truncate">
                      <ExternalLink href={source.url}>{source.title}</ExternalLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function BulletCard({
  title,
  items,
  icon,
}: {
  title: string;
  items: string[];
  icon: 'check' | 'alert' | 'chevronRight';
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-slate-400">—</p>
      ) : (
        <ul className="space-y-2 text-sm text-slate-600">
          {items.map((item) => (
            <li key={item} className="flex gap-2">
              <Icon name={icon} className="mt-0.5 size-4 shrink-0 text-slate-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- Detail panels (shown in modals) ---------------------------------------------------

/** The segment the 9 criteria were computed for (older results: the first one). */
export function scoredSegment(result: BankIdeaResearchResult): BankIdeaTargetSegment | undefined {
  const segments = result.targetSegments ?? [];
  return segments.find((s) => s.scored) ?? segments[0];
}

export interface SegmentActions {
  /** Full research of one segment; null when not allowed now (with the reason). */
  research: ((segment: string, rerun: boolean) => void) | null;
  researchDisabledReason: string | null;
  busy: boolean;
  /** A finished full research of this segment, if any, to jump to. */
  findRun: (segment: string) => BankIdeaRunDto | undefined;
  viewRun: (runId: string) => void;
}

export function TargetSegmentsPanel({
  result,
  currentRunId,
  actions,
}: {
  result: BankIdeaResearchResult;
  currentRunId: string;
  actions: SegmentActions;
}) {
  const segments = result.targetSegments ?? [];
  const scored = scoredSegment(result);
  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">
        Diurutkan dari skor saringan tertinggi (rata-rata ukuran, kemauan bayar, jangkauan, dan
        persaingan). Penilaian lengkap riset ini dihitung untuk segmen bertanda. "Riset ulang segmen
        ini" menjalankan riset baru yang dikunci ke segmen tersebut.
      </p>
      <ol className="space-y-4">
        {segments.map((segment, index) => {
          const isScored = segment === scored;
          const run = isScored ? undefined : actions.findRun(segment.segment);
          return (
            <li
              key={segment.segment}
              className={cn(
                'rounded-xl border p-4',
                isScored ? 'border-primary-200 bg-primary-50/40' : 'border-slate-200',
              )}
            >
              <div className="flex gap-3">
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                    isScored ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 flex-1 text-sm font-medium text-slate-900">
                      {segment.segment}
                    </p>
                    {segment.screening && (
                      <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">
                        {segment.screening.score.toLocaleString('id-ID')}
                        <span className="text-xs font-normal text-slate-400">/10</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {isScored && <Badge color="violet">Dinilai lengkap di riset ini</Badge>}
                    {segment.sizeEstimate && (
                      <span className="text-xs text-slate-500">
                        Perkiraan ukuran: {segment.sizeEstimate}
                      </span>
                    )}
                  </div>

                  {segment.screening && (
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                      {BANK_IDEA_SCREENING_DEFINITIONS.map((criterion) => {
                        const score = segment.screening!.scores[criterion.key];
                        return (
                          <div key={criterion.key} title={criterion.question}>
                            <p className="flex justify-between text-xs text-slate-500">
                              <span>{criterion.label}</span>
                              <span className="font-medium text-slate-700 tabular-nums">
                                {score}
                              </span>
                            </p>
                            <div className="mt-1">
                              <ScoreBar score={score} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(segment.reason || segment.sources.length > 0) && (
                    <details className="mt-3 text-sm">
                      <summary className="cursor-pointer text-xs font-medium text-primary-700">
                        Alasan & sumber
                      </summary>
                      {segment.reason && (
                        <p className="mt-1.5 whitespace-pre-line text-slate-600">
                          {segment.reason}
                        </p>
                      )}
                      {segment.sources.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-xs">
                          {segment.sources.map((source) => (
                            <li key={source.url} className="truncate">
                              <ExternalLink href={source.url}>{source.title}</ExternalLink>
                            </li>
                          ))}
                        </ul>
                      )}
                    </details>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {run && run.id !== currentRunId && (
                      <Button variant="secondary" size="sm" onClick={() => actions.viewRun(run.id)}>
                        Lihat hasil v{run.version}
                        {run.totalScore !== null ? ` · ${run.totalScore}` : ''}
                      </Button>
                    )}
                    {actions.research ? (
                      <Button
                        variant={run || isScored ? 'warning' : 'secondary'}
                        size="sm"
                        onClick={() =>
                          actions.research?.(segment.segment, Boolean(isScored || run))
                        }
                        loading={actions.busy}
                      >
                        <Icon name={isScored || run ? 'refresh' : 'search'} className="size-4" />
                        {isScored || run
                          ? 'Riset ulang segmen ini'
                          : 'Riset lengkap untuk segmen ini'}
                      </Button>
                    ) : (
                      actions.researchDisabledReason && (
                        <span className="text-xs text-slate-500">
                          {actions.researchDisabledReason}
                        </span>
                      )
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <AddSegmentForm segments={segments} actions={actions} />
    </div>
  );
}

/** Lets the user type a segment the AI missed; it runs as a full research locked to it. */
function AddSegmentForm({
  segments,
  actions,
}: {
  segments: BankIdeaTargetSegment[];
  actions: SegmentActions;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!actions.research) {
    return actions.researchDisabledReason ? (
      <p className="mt-5 text-xs text-slate-500">{actions.researchDisabledReason}</p>
    ) : null;
  }
  const research = actions.research;
  const submit = () => {
    const value = text.trim();
    if (!value) {
      setError('Tulis segmen yang ingin diriset.');
      return;
    }
    const existing = segments.find(
      (segment) => bankIdeaSegmentKey(segment.segment) === bankIdeaSegmentKey(value),
    );
    if (existing) {
      setError(`Segmen ini sudah ada: "${existing.segment}". Pakai tombol riset di atas.`);
      return;
    }
    setError(null);
    setText('');
    research(value, false);
  };
  return (
    <div className="mt-5 rounded-xl border border-dashed border-slate-300 p-4">
      <p className="mb-2 text-sm font-medium text-slate-900">Tambah segmen sendiri</p>
      <p className="mb-3 text-xs text-slate-500">
        Punya calon pembeli yang belum muncul? Tulis di sini, lalu segmen itu diriset lengkap
        sebagai versi baru.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <TextField
            label="Segmen"
            value={text}
            maxLength={BANK_IDEA_FOCUS_SEGMENT_MAX_LENGTH}
            placeholder="mis. Supermarket atau swalayan premium di kota besar"
            error={error ?? undefined}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <Button
          className="sm:mt-[1.625rem]"
          variant="secondary"
          onClick={submit}
          loading={actions.busy}
        >
          <Icon name="search" className="size-4" /> Riset segmen ini
        </Button>
      </div>
    </div>
  );
}

export function CriteriaPanel({ result }: { result: BankIdeaResearchResult }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {result.dimensions.map((dimension) => (
        <DimensionCard key={dimension.key} dimension={dimension} />
      ))}
    </div>
  );
}

export function CompetitorsPanel({ result }: { result: BankIdeaResearchResult }) {
  if (result.competitors.length === 0) {
    return <p className="text-sm text-slate-400">Tidak ada kompetitor yang ditemukan.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-slate-500">
          <tr>
            <th className="py-2 pr-4 font-medium">Nama</th>
            <th className="py-2 font-medium">Catatan</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {result.competitors.map((competitor) => (
            <tr key={competitor.name} className="align-top">
              <td className="py-2 pr-4 font-medium whitespace-nowrap text-slate-800">
                {competitor.url ? (
                  <ExternalLink href={competitor.url}>{competitor.name}</ExternalLink>
                ) : (
                  competitor.name
                )}
              </td>
              <td className="py-2 text-slate-600">{competitor.note || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---- Summary (main column) --------------------------------------------------------------

/** Score, dimension bars and strengths/risks/next steps. Details open in modals. */
export function ResearchSummary({
  run,
  result,
  outdated,
  onOpenDimension,
  onOpenDetails,
}: {
  run: BankIdeaRunDto;
  result: BankIdeaResearchResult;
  outdated: boolean;
  onOpenDimension: (key: string) => void;
  onOpenDetails: () => void;
}) {
  const redFlags = result.dimensions.filter((d) => d.redFlag);
  const primarySegment = scoredSegment(result);

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <ScoreCircle score={result.totalScore} label={result.label} size="lg" />
          <div className="min-w-0 flex-1">
            <p className={cn('text-lg font-semibold', LABEL_STYLES[result.label].text)}>
              {BANK_IDEA_LABEL_TEXT[result.label]}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Riset versi {run.version} · Pasar {BANK_IDEA_MARKET_SCOPE_LABELS[run.marketScope]} ·{' '}
              {formatDateTime(run.finishedAt)} · Rubrik {result.rubricVersion}
            </p>
            {primarySegment && (
              <p className="mt-2 text-sm text-slate-600">
                <span className="text-slate-500">Dihitung untuk:</span>{' '}
                <span className="font-medium text-slate-800">{primarySegment.segment}</span>
              </p>
            )}
            {result.summary.verdict && (
              <p className="mt-3 text-sm whitespace-pre-line text-slate-700">
                {result.summary.verdict}
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
          {result.dimensions.map((dimension) => (
            <button
              key={dimension.key}
              type="button"
              onClick={() => onOpenDimension(dimension.key)}
              className="rounded-lg p-2 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary-500"
              title="Lihat detail"
            >
              <p className="text-xs text-slate-500">
                {DIMENSIONS.get(dimension.key)?.label} · {dimension.weight}%
              </p>
              <p className="text-sm font-semibold text-slate-900 tabular-nums">
                {dimension.score.toLocaleString('id-ID')}/10
                {dimension.redFlag && <span className="ml-1 text-xs text-red-600">red flag</span>}
              </p>
              <div className="mt-1">
                <ScoreBar score={dimension.score} />
              </div>
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-5 border-t border-slate-100 pt-4 lg:grid-cols-3">
          <BulletCard title="Kekuatan" items={result.summary.strengths} icon="check" />
          <BulletCard title="Risiko terbesar" items={result.summary.risks} icon="alert" />
          <BulletCard
            title="Langkah validasi berikutnya"
            items={result.summary.nextSteps}
            icon="chevronRight"
          />
        </div>
        <div className="mt-4 flex justify-end border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={onOpenDetails}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-primary-700 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-primary-500"
          >
            Lihat detail penilaian <Icon name="chevronRight" className="size-4" />
          </button>
        </div>
      </Card>

      {redFlags.length > 0 && (
        <Alert variant="warning">
          Red flag: {redFlags.map((d) => DIMENSIONS.get(d.key)?.label).join(', ')} bernilai ≤{' '}
          {BANK_IDEA_RED_FLAG_MAX}/10.
          {result.cappedByRedFlag &&
            ' Karena itu labelnya dibatasi "Perlu validasi" walaupun total skornya tinggi.'}
        </Alert>
      )}
      {outdated && (
        <Alert variant="info">
          Ide sudah diubah setelah riset ini. Jalankan riset ulang agar skornya sesuai isi terbaru.
        </Alert>
      )}
    </div>
  );
}
