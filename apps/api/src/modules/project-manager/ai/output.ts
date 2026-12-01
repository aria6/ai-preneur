import {
  PM_CRITERION_STATUSES,
  PM_DEPARTMENTS,
  PM_DURATION_MAX_DAYS,
  PM_VERDICTS,
  pmCharterContentSchema,
  pmDelegationContentSchema,
  pmDelegationProblems,
  type PmCharterContent,
  type PmDelegationContent,
  type PmDraftResult,
  type PmDepartment,
  type PmPlanTask,
  type PmReportContent,
  type PmSource,
} from '@ai-preneur/shared';

import { extractJson, OutputError, safeUrl } from '../../../core/ai/json-output.js';

/**
 * AI text → trusted Project Manager HQ data. Lenient on shape (missing optional
 * parts become empty), strict on what matters; anything unusable throws
 * OutputError so the caller can ask for one cheap repair.
 */

const MAX_MARKDOWN = 20_000;

const cut = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, max) : '';

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const strings = (value: unknown, max: number, maxItems: number): string[] =>
  list(value)
    .map((item) => cut(item, max))
    .filter(Boolean)
    .slice(0, maxItems);

function days(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return Math.min(PM_DURATION_MAX_DAYS, Math.max(1, Math.round(n)));
}

const isDepartment = (value: unknown): value is PmDepartment =>
  typeof value === 'string' && (PM_DEPARTMENTS as readonly string[]).includes(value);

function sources(value: unknown): PmSource[] {
  const seen = new Set<string>();
  const out: PmSource[] = [];
  for (const item of list(value)) {
    const entry = record(item);
    const url = safeUrl(typeof item === 'string' ? item : entry.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ title: cut(entry.title, 200) || new URL(url).hostname, url });
    if (out.length >= 12) break;
  }
  return out;
}

// ---- Draft from a command --------------------------------------------------------------

export function parseDraft(text: string): PmDraftResult {
  const value = record(extractJson(text));
  const title = cut(value.title, 200);
  const goal = cut(value.goal, 2_000);
  if (!title || !goal) throw new OutputError('judul atau goal kosong');
  return {
    title,
    goal,
    objective: cut(value.objective, 2_000),
    durationDays: days(value.durationDays),
    notes: strings(value.notes, 300, 4),
  };
}

// ---- Charter -------------------------------------------------------------------------

export function parseCharter(text: string): PmCharterContent {
  const value = record(extractJson(text));
  const candidate: PmCharterContent = {
    hypothesis: cut(value.hypothesis, 1_000),
    scope: cut(value.scope, 2_000),
    outputForm: cut(value.outputForm, 1_000),
    durationDays: days(value.durationDays),
    successCriteria: list(value.successCriteria)
      .map((item) => {
        const entry = record(item);
        return {
          metric: cut(entry.metric, 200),
          target: cut(entry.target, 300),
          howMeasured: cut(entry.howMeasured, 500),
        };
      })
      .filter((item) => item.metric)
      .slice(0, 10),
    assumptions: strings(value.assumptions, 300, 10),
  };
  const parsed = pmCharterContentSchema.safeParse(candidate);
  if (!parsed.success)
    throw new OutputError('charter tidak lengkap (lingkup/bentuk output kosong)');
  return parsed.data;
}

// ---- Delegation plan -----------------------------------------------------------------

export function parseDelegation(text: string): PmDelegationContent {
  const value = record(extractJson(text));

  const departments = new Map<PmDepartment, string>();
  for (const item of list(value.departments)) {
    const entry = record(item);
    const key = typeof item === 'string' ? item : entry.key;
    if (isDepartment(key) && !departments.has(key)) departments.set(key, cut(entry.reason, 1_000));
  }

  // Refs are renumbered T1, T2, … by position; the AI's own refs map onto them.
  const rawTasks = list(value.tasks).slice(0, 30).map(record);
  const refs = rawTasks.map((_, index) => `T${index + 1}`);
  const refMap = new Map<string, string>();
  rawTasks.forEach((task, index) => {
    const original = cut(task.ref, 10).toUpperCase();
    if (original && !refMap.has(original)) refMap.set(original, refs[index]!);
  });

  const tasks: PmPlanTask[] = rawTasks
    .map((task, index): PmPlanTask | null => {
      const title = cut(task.title, 200);
      if (!title) return null;
      const rawAssignee = cut(task.assignee, 40);
      let assignee: PmPlanTask['assignee'] = 'hq';
      let department: PmDepartment | null = null;
      if (rawAssignee === 'owner') assignee = 'owner';
      else if (rawAssignee === 'department' || isDepartment(rawAssignee)) {
        const key = isDepartment(rawAssignee) ? rawAssignee : task.department;
        if (isDepartment(key)) {
          assignee = 'department';
          department = key;
          if (!departments.has(key)) departments.set(key, '');
        } else assignee = 'owner';
      }
      const ref = refs[index]!;
      return {
        ref,
        title,
        summary: cut(task.summary, 1_000),
        why: cut(task.why, 1_000),
        outcome: cut(task.outcome, 1_000),
        ownerSteps: assignee === 'owner' ? strings(task.ownerSteps, 300, 10) : [],
        description: cut(task.description, 2_000),
        assignee,
        department,
        dependsOn: [
          ...new Set(
            strings(task.dependsOn, 10, 10)
              .map((dep) => refMap.get(dep.toUpperCase()))
              .filter((dep): dep is string => dep !== undefined && dep !== ref),
          ),
        ],
        dueDay: days(task.dueDay),
      };
    })
    .filter((task): task is PmPlanTask => task !== null);
  // Dependencies on tasks dropped above (no title) are removed.
  const kept = new Set(tasks.map((task) => task.ref));
  for (const task of tasks) task.dependsOn = task.dependsOn.filter((dep) => kept.has(dep));

  const mandates: PmDelegationContent['mandates'] = [];
  for (const item of list(value.mandates)) {
    const entry = record(item);
    if (!isDepartment(entry.department) || mandates.some((m) => m.department === entry.department))
      continue;
    if (!departments.has(entry.department)) continue;
    const scope = cut(entry.scope, 2_000);
    if (!scope) continue;
    mandates.push({
      department: entry.department,
      summary: cut(entry.summary, 1_000),
      scope,
      deliverables: strings(entry.deliverables, 300, 10),
      successCriteria: strings(entry.successCriteria, 300, 10),
      deadlineDay: days(entry.deadlineDay),
    });
  }
  // A department without a mandate gets one built from its tasks.
  for (const key of departments.keys()) {
    if (mandates.some((m) => m.department === key)) continue;
    const own = tasks.filter((task) => task.department === key).map((task) => task.title);
    mandates.push({
      department: key,
      summary: '',
      scope: own.length > 0 ? own.join('; ').slice(0, 2_000) : 'Mendukung goal project ini.',
      deliverables: own.slice(0, 10),
      successCriteria: [],
      deadlineDay: null,
    });
  }

  const plan = {
    departments: [...departments].map(([key, reason]) => ({ key, reason })),
    tasks,
    mandates,
  };
  const problems = pmDelegationProblems(plan);
  if (problems.length > 0) throw new OutputError(problems[0]!.message);
  const parsed = pmDelegationContentSchema.safeParse(plan);
  if (!parsed.success) throw new OutputError('rencana delegasi tidak lengkap (tidak ada task)');
  return parsed.data;
}

// ---- HQ task result ------------------------------------------------------------------

export function parseTaskResult(text: string): {
  summary: string;
  content: string;
  sources: PmSource[];
} {
  const value = record(extractJson(text));
  const summary = cut(value.summary, 1_500);
  const content = cut(value.content, MAX_MARKDOWN);
  if (!summary || !content) throw new OutputError('ringkasan atau isi laporan kosong');
  return { summary, content, sources: sources(value.sources) };
}

// ---- Final report --------------------------------------------------------------------

export function parseReport(text: string): PmReportContent {
  const value = record(extractJson(text));
  const answer = cut(value.answer, 3_000);
  if (!answer) throw new OutputError('jawaban atas goal kosong');
  const verdict = (PM_VERDICTS as readonly unknown[]).includes(value.verdict)
    ? (value.verdict as PmReportContent['verdict'])
    : null;
  return {
    verdict,
    answer,
    criteria: list(value.criteria)
      .map((item) => {
        const entry = record(item);
        const status = (PM_CRITERION_STATUSES as readonly unknown[]).includes(entry.status)
          ? (entry.status as PmReportContent['criteria'][number]['status'])
          : 'unclear';
        return {
          metric: cut(entry.metric, 200),
          target: cut(entry.target, 300),
          actual: cut(entry.actual, 1_000),
          status,
        };
      })
      .filter((item) => item.metric)
      .slice(0, 10),
    content: cut(value.content, MAX_MARKDOWN),
    nextSteps: strings(value.nextSteps, 500, 8),
  };
}

export { OutputError };

// ---- Synced instructions ------------------------------------------------------------------

/** key → new instruction; every expected key must be present. */
export function parseSync(text: string, expectedKeys: string[]): Map<string, string> {
  const value = record(extractJson(text));
  const out = new Map<string, string>();
  for (const item of list(value.items)) {
    const entry = record(item);
    const key = cut(entry.key, 40);
    const instruction = cut(entry.instruction, 2_000);
    if (key && instruction && expectedKeys.includes(key)) out.set(key, instruction);
  }
  const missing = expectedKeys.filter((key) => !out.has(key));
  if (missing.length > 0) throw new OutputError(`instruksi untuk ${missing.join(', ')} tidak ada`);
  return out;
}
