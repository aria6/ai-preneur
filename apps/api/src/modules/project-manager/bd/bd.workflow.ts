import type { DatabaseExecutor, PmBdCaseRow } from '@ai-preneur/database';
import {
  BD_CAPITAL_VERSION_LABELS,
  BD_PROJECTION_MONTHS,
  BD_RISK_LEVEL_LABELS,
  BD_SCENARIO_LABELS,
  BD_VERDICT_LABELS,
  type BdCalc,
  type BdCapitalContent,
  type BdConclusionContent,
  type BdModelContent,
  type BdPricingContent,
  type BdProjectionContent,
  type BdSettings,
  type PmTaskResult,
} from '@ai-preneur/shared';

import { taskResultsOf } from '../pm.mappers.js';
import { createPmRepository } from '../pm.repository.js';
import { isResolvedTask, mandatePrerequisites } from '../social/sm.workflow.js';
import { computeCase } from './bd.calc.js';
import { createBdRepository } from './bd.repository.js';

/**
 * BD Manager AIgent steps shared by PM HQ (project advanced / cancelled), the BD service
 * (owner actions) and the BD job (AI results). Callers hold the project row lock.
 */

export interface BdCaseContents {
  model: BdModelContent | null;
  capital: BdCapitalContent | null;
  pricing: BdPricingContent | null;
  projection: BdProjectionContent | null;
  conclusion: BdConclusionContent | null;
}

export function contentsOf(row: PmBdCaseRow): BdCaseContents {
  return {
    model: (row.model as BdModelContent | null) ?? null,
    capital: (row.capital as BdCapitalContent | null) ?? null,
    pricing: (row.pricing as BdPricingContent | null) ?? null,
    projection: (row.projection as BdProjectionContent | null) ?? null,
    conclusion: (row.conclusion as BdConclusionContent | null) ?? null,
  };
}

/**
 * Numbers from the stages that are settled: a stage still waiting for the owner's
 * review is left out until approved (except when `includeDraft`).
 */
export function calcOf(row: PmBdCaseRow, settings: BdSettings, includeDraft = false): BdCalc {
  const contents = contentsOf(row);
  const settled = (stage: 'capital' | 'pricing' | 'projection') =>
    includeDraft || row.status !== 'review' || row.stage !== stage;
  return computeCase(
    {
      capital: settled('capital') ? contents.capital : null,
      pricing: settled('pricing') ? contents.pricing : null,
      projection: settled('projection') ? contents.projection : null,
      capitalVersion: row.capitalVersion,
    },
    settings,
  );
}

/**
 * Starts the Business Case of the project's business development mandate once the tasks
 * it depends on are resolved (and its instruction is in sync with the owner's edits).
 * Returns true when a case was started.
 */
export async function startReadyBdCase(tx: DatabaseExecutor, projectId: string): Promise<boolean> {
  const pm = createPmRepository(tx);
  const bd = createBdRepository(tx);
  const row = await bd.findMandateOfProject(projectId);
  if (!row || row.project.status !== 'running') return false;
  const { mandate } = row;
  if (mandate.status !== 'awaiting_department' || mandate.instructionStale) return false;
  if (await bd.openCaseOfMandate(mandate.id)) return false;
  const tasks = await pm.listTasks(projectId);
  if (!mandatePrerequisites(tasks, mandate.id).every(isResolvedTask)) return false;
  // No department task left to report on (all cancelled): nothing to do.
  if (!tasks.some((task) => task.mandateId === mandate.id && !isResolvedTask(task))) return false;

  await bd.insertCase({ projectId, mandateId: mandate.id, status: 'drafting', stage: 'model' });
  await pm.updateMandate(mandate.id, { status: 'in_progress' });
  // No other bd_stage job can be active: the mandate had no open case.
  await pm.insertJob({
    projectId,
    kind: 'bd_stage',
    taskId: null,
    revisionNote: null,
    requestedById: null,
  });
  return true;
}

/**
 * Project cancelled: the open case stops (its queued job and review closed by PM HQ, the
 * running job returned so the caller can stop it).
 */
export async function cancelBdCase(
  tx: DatabaseExecutor,
  projectId: string,
  userId: string | null,
): Promise<{ runningJobId: string | null }> {
  const bd = createBdRepository(tx);
  const pm = createPmRepository(tx);
  const open = await bd.openCaseOfProject(projectId);
  if (!open || open.status === 'completed') return { runningJobId: null };
  const running = await pm.cancelJobsOfKind(projectId, 'bd_stage');
  await pm.resolveProjectDecisions(projectId, ['bd_stage_review'], userId);
  await bd.updateCase(open.id, { status: 'cancelled' });
  return { runningJobId: running?.id ?? null };
}

// ---- Report to HQ -------------------------------------------------------------------------

const rupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(value))}`;
const monthText = (month: number | null) =>
  month === null ? `belum dalam ${BD_PROJECTION_MONTHS} bulan` : `bulan ke-${month}`;

/** The case as a Markdown report: the department's result for HQ. */
export function caseMarkdown(row: PmBdCaseRow, calc: BdCalc): string {
  const { model, conclusion, projection } = contentsOf(row);
  if (!conclusion) return '';
  const parts: string[] = [
    `## Kesimpulan: ${BD_VERDICT_LABELS[conclusion.verdict]}`,
    conclusion.summary,
  ];
  if (conclusion.reasons.length > 0)
    parts.push(`**Alasan utama**\n${conclusion.reasons.map((r) => `- ${r}`).join('\n')}`);
  if (model) parts.push(`## Model bisnis\n${model.summary}`);
  if (calc.capital) {
    const v = calc.capital[row.capitalVersion];
    parts.push(
      `## Kebutuhan modal (versi ${BD_CAPITAL_VERSION_LABELS[row.capitalVersion]})\n- Peralatan & setup: ${rupiah(v.capex)}\n- Biaya peluncuran: ${rupiah(v.launch)}\n- Biaya tetap: ${rupiah(v.monthly)}/bulan\n- Versi Minimal ${rupiah(calc.capital.minimal.upfront)} vs Ideal ${rupiah(calc.capital.ideal.upfront)} (modal awal sebelum modal kerja)`,
    );
  }
  if (calc.unit)
    parts.push(
      `## Harga & margin\nRata-rata per ${projection?.unitLabel ?? 'unit'}: harga ${rupiah(calc.unit.price)}, HPP ${rupiah(calc.unit.hpp)} (untung kotor ${rupiah(calc.unit.price - calc.unit.hpp)}).`,
    );
  if (calc.scenarios) {
    const rows = calc.scenarios.map(
      (s) =>
        `| ${BD_SCENARIO_LABELS[s.scenario]} | ${monthText(s.profitableMonth)} | ${monthText(s.paybackMonth)} | ${rupiah(s.totalCapital)} | ${rupiah(s.endMonthlyProfit)} |`,
    );
    parts.push(
      `## Proyeksi ${BD_PROJECTION_MONTHS} bulan\n| Skenario | Mulai untung bulanan | Balik modal | Total modal | Laba bulan ke-${BD_PROJECTION_MONTHS} |\n|---|---|---|---|---|\n${rows.join('\n')}`,
    );
  }
  if (calc.criteria && calc.criteria.length > 0)
    parts.push(
      `## Kriteria Proyeksi\n${calc.criteria.map((c) => `- ${c.passed ? '✅' : '❌'} ${c.label}: ${c.actual} (target ${c.target})`).join('\n')}`,
    );
  if (conclusion.risks.length > 0)
    parts.push(
      `## Risiko\n${conclusion.risks.map((r) => `- **${r.title}** (${BD_RISK_LEVEL_LABELS[r.level]}): ${r.impact} — ${r.mitigation}`).join('\n')}`,
    );
  if (conclusion.changes.length > 0)
    parts.push(`## Yang perlu diubah\n${conclusion.changes.map((c) => `- ${c}`).join('\n')}`);
  if (conclusion.nextSteps.length > 0)
    parts.push(`## Langkah berikutnya\n${conclusion.nextSteps.map((s) => `- ${s}`).join('\n')}`);
  return parts.join('\n\n');
}

/**
 * Conclusion approved: the report becomes the result of the mandate's tasks (a new
 * version when it was reported before), mandate and case completed.
 */
export async function reportBdCase(
  tx: DatabaseExecutor,
  row: PmBdCaseRow,
  calc: BdCalc,
): Promise<void> {
  const pm = createPmRepository(tx);
  const { conclusion } = contentsOf(row);
  if (!conclusion) return;
  const now = new Date();
  const markdown = caseMarkdown(row, calc);
  for (const task of await pm.listTasks(row.projectId)) {
    if (task.mandateId !== row.mandateId || task.status === 'cancelled') continue;
    const results = taskResultsOf(task);
    const entry: PmTaskResult = {
      version: results.length + 1,
      summary:
        `${BD_VERDICT_LABELS[conclusion.verdict]} — ${conclusion.summary.split('\n')[0]!}`.slice(
          0,
          500,
        ),
      content: markdown,
      sources: [],
      revisionNote: null,
      createdAt: now.toISOString(),
    };
    await pm.updateTask(task.id, {
      status: 'done',
      results: [...results, entry],
      completedAt: task.completedAt ?? now,
    });
  }
  await createBdRepository(tx).updateCase(row.id, {
    status: 'completed',
    stage: 'conclusion',
    conclusionStale: false,
    completedAt: row.completedAt ?? now,
  });
  await pm.updateMandate(row.mandateId, { status: 'completed' });
}
