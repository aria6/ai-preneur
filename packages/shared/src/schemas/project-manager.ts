import { z } from 'zod';

import { BANK_IDEA_LABELS } from './bank-idea.js';

/**
 * Project Manager HQ — follows up an idea (or any goal) the owner wants to pursue:
 * goal (+ optional objective) → AI charter → AI delegation plan (departments, tasks,
 * mandates) → execution → final report that answers the goal. Every step the AI
 * proposes waits for the owner's confirmation (Inbox Keputusan).
 *
 * HQ itself runs research/analysis tasks; owner tasks are ticked by hand; department
 * mandates go to the department's manager (phase 2: Social Media Manager AIgent, see
 * pm-social.ts; Business Development: BD Manager AIgent, see pm-bd.ts); other departments'
 * mandates wait until that department exists.
 */

// ---- Departments ---------------------------------------------------------------------

export const PM_DEPARTMENTS = [
  'social_media',
  'business_development',
  'software_house',
  'digital_marketing',
  'digital_content',
  'education',
  'iot',
  'food_estate',
] as const;
export type PmDepartment = (typeof PM_DEPARTMENTS)[number];

export interface PmDepartmentInfo {
  label: string;
  /** Who receives the mandate inside the department. */
  manager: string;
  /** What the department can take on (also given to the AI). */
  description: string;
  /** Whether it can already run a mandate. None can in phase 1. */
  available: boolean;
  /** Shown next to an unavailable department. */
  availabilityNote: string;
}

export const PM_DEPARTMENT_INFO: Record<PmDepartment, PmDepartmentInfo> = {
  social_media: {
    label: 'Social Media AIgency',
    manager: 'Social Media Manager AIgent',
    description:
      'Campaign media sosial: rencana konten, brief/script per konten, posting terjadwal (Instagram dulu), membaca performa, komentar, dan DM.',
    available: true,
    availabilityNote: '',
  },
  business_development: {
    label: 'Business Development AIgency',
    manager: 'BD Manager AIgent',
    description:
      'Business case: model bisnis, kebutuhan modal (minimal & ideal), sistem harga & margin, proyeksi 24 bulan (BEP, balik modal), risiko, dan rekomendasi Lanjut/Ubah/Stop.',
    available: true,
    availabilityNote: '',
  },
  software_house: {
    label: 'Software House Agency',
    manager: 'PM Software House',
    description: 'Membangun website, landing page, aplikasi, dan otomasi.',
    available: false,
    availabilityNote: 'Belum tersedia',
  },
  digital_marketing: {
    label: 'Digital Marketing Agency',
    manager: 'PM Digital Marketing',
    description: 'Iklan berbayar, SEO, email marketing, funnel, dan pengumpulan leads/waitlist.',
    available: false,
    availabilityNote: 'Belum tersedia',
  },
  digital_content: {
    label: 'Digital Content Agency',
    manager: 'PM Digital Content',
    description: 'Produksi konten: video, desain, artikel, dan materi kreatif.',
    available: false,
    availabilityNote: 'Belum tersedia',
  },
  education: {
    label: 'Education Agency',
    manager: 'PM Education',
    description: 'Kelas, kursus, workshop, dan materi edukasi.',
    available: false,
    availabilityNote: 'Belum tersedia',
  },
  iot: {
    label: 'IoT Agency',
    manager: 'PM IoT',
    description: 'Perangkat IoT, sensor, prototipe hardware, dan monitoring.',
    available: false,
    availabilityNote: 'Belum tersedia',
  },
  food_estate: {
    label: 'Food Estate Agency',
    manager: 'PM Food Estate',
    description: 'Budidaya, pertanian/perikanan, lahan, dan rantai pasok pangan.',
    available: false,
    availabilityNote: 'Belum tersedia',
  },
};

// ---- Projects ------------------------------------------------------------------------

export const PM_PROJECT_STATUSES = [
  'charter_drafting',
  'charter_review',
  'delegation_drafting',
  'delegation_review',
  'running',
  'report_drafting',
  'report_review',
  'completed',
  'cancelled',
] as const;
export type PmProjectStatus = (typeof PM_PROJECT_STATUSES)[number];
export const PM_PROJECT_STATUS_LABELS: Record<PmProjectStatus, string> = {
  charter_drafting: 'Charter disusun AI',
  charter_review: 'Review charter',
  delegation_drafting: 'Rencana delegasi disusun AI',
  delegation_review: 'Review rencana delegasi',
  running: 'Berjalan',
  report_drafting: 'Laporan akhir disusun AI',
  report_review: 'Review laporan akhir',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};
/** Statuses where the project is closed (only archive/delete remain). */
export const PM_CLOSED_STATUSES: readonly PmProjectStatus[] = ['completed', 'cancelled'];

export const PM_TITLE_MAX_LENGTH = 200;
export const PM_TEXT_MAX_LENGTH = 2_000;
export const PM_NOTE_MAX_LENGTH = 2_000;
export const PM_DURATION_MAX_DAYS = 365;
/** The owner's free-form instruction ("Perintah") a project starts from. */
export const PM_COMMAND_MAX_LENGTH = 4_000;

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} maksimal ${max} karakter`);
const requiredText = (max: number, label: string) =>
  text(max, label).min(1, `${label} wajib diisi`);
const durationDays = z
  .number({ error: 'Durasi harus berupa angka' })
  .int('Durasi harus bilangan bulat')
  .min(1, 'Durasi minimal 1 hari')
  .max(PM_DURATION_MAX_DAYS, `Durasi maksimal ${PM_DURATION_MAX_DAYS} hari`);

export const createPmProjectRequestSchema = z.object({
  /** Original instruction; kept and given to the AI with the goal. */
  command: text(PM_COMMAND_MAX_LENGTH, 'Perintah').default(''),
  title: requiredText(PM_TITLE_MAX_LENGTH, 'Judul'),
  goal: requiredText(PM_TEXT_MAX_LENGTH, 'Sasaran'),
  objective: text(PM_TEXT_MAX_LENGTH, 'Objektif').default(''),
  durationDays: durationDays.nullable().default(null),
  bankIdeaId: z.uuid('ID ide tidak valid').nullable().default(null),
});
export type CreatePmProjectRequest = z.input<typeof createPmProjectRequestSchema>;

export const PM_LIST_FILTERS = ['active', 'archived'] as const;
export type PmListFilter = (typeof PM_LIST_FILTERS)[number];
export const pmProjectListQuerySchema = z.object({
  filter: z.enum(PM_LIST_FILTERS).default('active'),
  bankIdeaId: z.uuid('ID ide tidak valid').optional(),
});

/** "Minta revisi AI" on a charter, delegation plan, HQ task result or final report. */
export const pmReviseRequestSchema = z.object({
  note: requiredText(PM_NOTE_MAX_LENGTH, 'Catatan revisi'),
});
export type PmReviseRequest = z.infer<typeof pmReviseRequestSchema>;

// ---- Charter -------------------------------------------------------------------------

export const pmSuccessCriterionSchema = z.object({
  metric: requiredText(200, 'Ukuran'),
  target: text(300, 'Target'),
  howMeasured: text(500, 'Cara mengukur'),
});
export type PmSuccessCriterion = z.infer<typeof pmSuccessCriterionSchema>;

export const pmCharterContentSchema = z.object({
  /** Empty when the goal is not a validation (e.g. "hitung HPP"). */
  hypothesis: text(1_000, 'Hipotesis'),
  scope: requiredText(PM_TEXT_MAX_LENGTH, 'Lingkup'),
  outputForm: requiredText(1_000, 'Bentuk output'),
  durationDays: durationDays.nullable(),
  /** Numbers/targets only when the goal is measurable; may be empty. */
  successCriteria: z.array(pmSuccessCriterionSchema).max(10, 'Maksimal 10 ukuran sukses'),
  assumptions: z.array(requiredText(300, 'Asumsi')).max(10, 'Maksimal 10 asumsi'),
});
export type PmCharterContent = z.infer<typeof pmCharterContentSchema>;

export const approvePmCharterRequestSchema = z.object({
  /** Edited charter; omitted = approve the AI's version as is. */
  content: pmCharterContentSchema.optional(),
});
export type ApprovePmCharterRequest = z.input<typeof approvePmCharterRequestSchema>;

// ---- Delegation plan -----------------------------------------------------------------

export const PM_ASSIGNEES = ['hq', 'owner', 'department'] as const;
export type PmAssignee = (typeof PM_ASSIGNEES)[number];
export const PM_ASSIGNEE_LABELS: Record<PmAssignee, string> = {
  hq: 'HQ sendiri (riset/analisis AI)',
  owner: 'Manual (Anda)',
  department: 'Departemen',
};

export const PM_TASK_REF_PATTERN = /^T\d{1,3}$/;
const taskRef = z.string().regex(PM_TASK_REF_PATTERN, 'Kode tugas harus seperti T1, T2, …');
const departmentKey = z.enum(PM_DEPARTMENTS, { error: 'Departemen tidak dikenal' });

export const pmPlanTaskSchema = z.object({
  ref: taskRef,
  title: requiredText(PM_TITLE_MAX_LENGTH, 'Judul tugas'),
  // ---- For the owner (plain, human language) ----
  /** What is done, in everyday words. */
  summary: text(1_000, 'Apa yang dikerjakan').default(''),
  /** Why it matters for the project's sasaran. */
  why: text(1_000, 'Kenapa perlu').default(''),
  /** What the owner will receive. */
  outcome: text(1_000, 'Hasilnya nanti').default(''),
  /** Owner tasks: concrete steps for the owner. */
  ownerSteps: z.array(requiredText(300, 'Langkah')).max(10).default([]),
  // ---- For the executing AI (HQ/department) ----
  /** Technical instruction for whoever executes (not shown by default). */
  description: text(PM_TEXT_MAX_LENGTH, 'Instruksi untuk AI'),
  assignee: z.enum(PM_ASSIGNEES, { error: 'Pelaksana tidak dikenal' }),
  /** Set when assignee = department. */
  department: departmentKey.nullable(),
  /** Refs of tasks that must be done first. */
  dependsOn: z.array(taskRef).max(10),
  /** Target day counted from the start of execution. */
  dueDay: durationDays.nullable(),
});
export type PmPlanTask = z.infer<typeof pmPlanTaskSchema>;

export const pmPlanDepartmentSchema = z.object({
  key: departmentKey,
  reason: text(1_000, 'Alasan'),
});
export type PmPlanDepartment = z.infer<typeof pmPlanDepartmentSchema>;

export const pmMandateDraftSchema = z.object({
  department: departmentKey,
  /** For the owner: what the department is asked to do, in everyday words. */
  summary: text(1_000, 'Ringkasan mandat').default(''),
  /** For the department's AI: the detailed instruction ('' = written by the AI after an edit). */
  scope: text(PM_TEXT_MAX_LENGTH, 'Instruksi mandat').default(''),
  deliverables: z.array(requiredText(300, 'Deliverable')).max(10),
  successCriteria: z.array(requiredText(300, 'Ukuran sukses')).max(10),
  deadlineDay: durationDays.nullable(),
});
export type PmMandateDraft = z.infer<typeof pmMandateDraftSchema>;

/** Problems of a plan as `{ path, message }` (empty = valid). Shared by API and form. */
export function pmDelegationProblems(plan: {
  departments: readonly { key: string }[];
  tasks: readonly {
    ref: string;
    assignee: string;
    department: string | null;
    dependsOn: readonly string[];
  }[];
  mandates: readonly { department: string; summary?: string; scope?: string }[];
}): { path: (string | number)[]; message: string }[] {
  const problems: { path: (string | number)[]; message: string }[] = [];
  const departments = new Set<string>();
  plan.departments.forEach((department, index) => {
    if (departments.has(department.key))
      problems.push({ path: ['departments', index], message: 'Departemen dipilih dua kali.' });
    departments.add(department.key);
  });

  const refs = new Map<string, readonly string[]>();
  plan.tasks.forEach((task, index) => {
    if (refs.has(task.ref))
      problems.push({
        path: ['tasks', index, 'ref'],
        message: `Kode ${task.ref} dipakai dua kali.`,
      });
    refs.set(task.ref, task.dependsOn);
    if (task.assignee === 'department') {
      if (!task.department)
        problems.push({ path: ['tasks', index, 'department'], message: 'Pilih departemennya.' });
      else if (!departments.has(task.department))
        problems.push({
          path: ['tasks', index, 'department'],
          message: 'Departemen tugas ini belum dipilih di daftar departemen.',
        });
    }
  });
  plan.tasks.forEach((task, index) => {
    for (const dep of task.dependsOn) {
      if (dep === task.ref)
        problems.push({
          path: ['tasks', index, 'dependsOn'],
          message: 'Tugas tidak bisa bergantung pada dirinya sendiri.',
        });
      else if (!refs.has(dep))
        problems.push({
          path: ['tasks', index, 'dependsOn'],
          message: `Tugas ${dep} tidak ada.`,
        });
    }
  });

  // Dependency cycles (A → B → A) would block the tasks forever.
  const state = new Map<string, 'visiting' | 'done'>();
  let cycle = false;
  const visit = (ref: string) => {
    if (cycle || state.get(ref) === 'done') return;
    if (state.get(ref) === 'visiting') {
      cycle = true;
      return;
    }
    state.set(ref, 'visiting');
    for (const dep of refs.get(ref) ?? []) if (refs.has(dep)) visit(dep);
    state.set(ref, 'done');
  };
  for (const ref of refs.keys()) visit(ref);
  if (cycle) problems.push({ path: ['tasks'], message: 'Ketergantungan antar tugas berputar.' });

  const mandated = new Set<string>();
  plan.mandates.forEach((mandate, index) => {
    if (!mandate.summary?.trim() && !mandate.scope?.trim())
      problems.push({
        path: ['mandates', index, 'summary'],
        message: 'Isi ringkasan mandat untuk setiap departemen.',
      });
    if (!departments.has(mandate.department))
      problems.push({
        path: ['mandates', index, 'department'],
        message: 'Mandat untuk departemen yang tidak dipilih.',
      });
    if (mandated.has(mandate.department))
      problems.push({
        path: ['mandates', index, 'department'],
        message: 'Satu departemen satu mandat.',
      });
    mandated.add(mandate.department);
  });
  for (const key of departments) {
    if (!mandated.has(key))
      problems.push({
        path: ['mandates'],
        message: 'Setiap departemen yang dipilih butuh mandat.',
      });
  }
  return problems;
}

export const pmDelegationContentSchema = z
  .object({
    departments: z.array(pmPlanDepartmentSchema).max(PM_DEPARTMENTS.length),
    tasks: z.array(pmPlanTaskSchema).min(1, 'Minimal 1 tugas').max(30, 'Maksimal 30 tugas'),
    mandates: z.array(pmMandateDraftSchema).max(PM_DEPARTMENTS.length),
  })
  .superRefine((plan, ctx) => {
    for (const problem of pmDelegationProblems(plan)) {
      ctx.addIssue({ code: 'custom', path: problem.path, message: problem.message });
    }
  });
export type PmDelegationContent = z.infer<typeof pmDelegationContentSchema>;

export const approvePmDelegationRequestSchema = z.object({
  /** Edited plan; omitted = approve the AI's version as is. */
  content: pmDelegationContentSchema.optional(),
});
export type ApprovePmDelegationRequest = z.input<typeof approvePmDelegationRequestSchema>;

// ---- Tasks ---------------------------------------------------------------------------

export const PM_TASK_STATUSES = [
  'todo',
  'queued',
  'running',
  'review',
  'failed',
  'waiting_department',
  'done',
  'cancelled',
] as const;
export type PmTaskStatus = (typeof PM_TASK_STATUSES)[number];
export const PM_TASK_STATUS_LABELS: Record<PmTaskStatus, string> = {
  todo: 'Belum mulai',
  queued: 'Antre',
  running: 'Dikerjakan AI',
  review: 'Butuh review',
  failed: 'Gagal',
  waiting_department: 'Menunggu departemen',
  done: 'Selesai',
  cancelled: 'Dibatalkan',
};

export const pmSourceSchema = z.object({ title: z.string(), url: z.string() });
export type PmSource = z.infer<typeof pmSourceSchema>;

/** A report written by HQ for one task (each revision is a new version). */
export const pmTaskResultSchema = z.object({
  version: z.number().int(),
  summary: z.string(),
  /** Markdown (headings, lists, tables, bold, links). */
  content: z.string(),
  sources: z.array(pmSourceSchema),
  revisionNote: z.string().nullable(),
  createdAt: z.string(),
});
export type PmTaskResult = z.infer<typeof pmTaskResultSchema>;

/** Owner tasks: ticked by hand. */
export const updatePmOwnerTaskRequestSchema = z.object({
  status: z.enum(['todo', 'done', 'cancelled'], { error: 'Status tidak dikenal' }),
  note: text(PM_NOTE_MAX_LENGTH, 'Catatan').default(''),
});
export type UpdatePmOwnerTaskRequest = z.input<typeof updatePmOwnerTaskRequestSchema>;

// ---- Final report --------------------------------------------------------------------

export const PM_VERDICTS = ['go', 'pivot', 'kill'] as const;
export type PmVerdict = (typeof PM_VERDICTS)[number];
export const PM_VERDICT_LABELS: Record<PmVerdict, string> = {
  go: 'Go — lanjutkan',
  pivot: 'Pivot — ubah arah',
  kill: 'Kill — hentikan',
};
export const PM_CRITERION_STATUSES = ['met', 'not_met', 'unclear'] as const;
export type PmCriterionStatus = (typeof PM_CRITERION_STATUSES)[number];
export const PM_CRITERION_STATUS_LABELS: Record<PmCriterionStatus, string> = {
  met: 'Tercapai',
  not_met: 'Tidak tercapai',
  unclear: 'Belum jelas',
};

export const pmReportContentSchema = z.object({
  /** Only for validation goals. */
  verdict: z.enum(PM_VERDICTS).nullable(),
  /** The direct answer to the goal. */
  answer: z.string(),
  criteria: z.array(
    z.object({
      metric: z.string(),
      target: z.string(),
      actual: z.string(),
      status: z.enum(PM_CRITERION_STATUSES),
    }),
  ),
  /** Markdown body: findings, evidence. */
  content: z.string(),
  nextSteps: z.array(z.string()),
});
export type PmReportContent = z.infer<typeof pmReportContentSchema>;

// ---- Decisions (Inbox Keputusan) ------------------------------------------------------

export const PM_DECISION_KINDS = [
  'charter_review',
  'delegation_review',
  'task_review',
  'report_review',
  'sm_strategy_review',
  'sm_content_review',
  'sm_content_issue',
  'bd_stage_review',
] as const;
export type PmDecisionKind = (typeof PM_DECISION_KINDS)[number];
export const PM_DECISION_KIND_LABELS: Record<PmDecisionKind, string> = {
  charter_review: 'Review charter',
  delegation_review: 'Review rencana delegasi',
  task_review: 'Review hasil tugas',
  report_review: 'Review laporan akhir',
  sm_strategy_review: 'Review strategi & kalender campaign',
  sm_content_review: 'Tinjau video konten',
  sm_content_issue: 'Konten perlu keputusan',
  bd_stage_review: 'Review business case',
};
export const PM_DECISION_RESOLUTIONS = ['approved', 'revised', 'cancelled'] as const;
export type PmDecisionResolution = (typeof PM_DECISION_RESOLUTIONS)[number];

export const pmDecisionListQuerySchema = z.object({
  status: z.enum(['open', 'resolved']).default('open'),
});

// ---- DTOs ----------------------------------------------------------------------------

const isoDate = z.string();

export const PM_JOB_KINDS = [
  'charter',
  'delegation',
  'task',
  'report',
  'sync',
  'sm_strategy',
  'sm_produce',
  'sm_evaluation',
  'sm_theme',
  'bd_stage',
] as const;
export type PmJobKind = (typeof PM_JOB_KINDS)[number];
export const PM_JOB_KIND_LABELS: Record<PmJobKind, string> = {
  charter: 'Menyusun charter',
  delegation: 'Menyusun rencana delegasi',
  task: 'Mengerjakan tugas',
  report: 'Menyusun laporan akhir',
  sync: 'Menyesuaikan instruksi AI dengan perubahan anda',
  sm_strategy: 'Riset & menyusun strategi campaign',
  sm_produce: 'Menulis naskah video minggu ini',
  sm_evaluation: 'Mengevaluasi hasil minggu ini',
  sm_theme: 'Merancang tema video',
  bd_stage: 'Menyusun business case',
};
export const PM_JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'cancelled'] as const;
export type PmJobStatus = (typeof PM_JOB_STATUSES)[number];

export const pmActiveJobSchema = z.object({
  id: z.string(),
  kind: z.enum(PM_JOB_KINDS),
  taskId: z.string().nullable(),
  status: z.enum(['queued', 'running']),
  /** 1-based place in the platform-wide PM HQ queue (running = 1). */
  queuePosition: z.number().int(),
  startedAt: isoDate.nullable(),
  /** What the running job is doing right now (e.g. "Mengecek adegan…"), if it says. */
  progress: z.string().nullable(),
  /** The content the running job is working on, if any. */
  contentId: z.string().nullable(),
});
export type PmActiveJobDto = z.infer<typeof pmActiveJobSchema>;

export const pmJobSchema = z.object({
  id: z.string(),
  kind: z.enum(PM_JOB_KINDS),
  taskId: z.string().nullable(),
  status: z.enum(PM_JOB_STATUSES),
  errorMessage: z.string().nullable(),
  durationMs: z.number().nullable(),
  createdAt: isoDate,
  finishedAt: isoDate.nullable(),
});
export type PmJobDto = z.infer<typeof pmJobSchema>;

export const pmIdeaSnapshotSchema = z.object({
  title: z.string(),
  summary: z.string(),
  latestScore: z.number().nullable(),
  latestLabel: z.enum(BANK_IDEA_LABELS).nullable(),
});
export type PmIdeaSnapshot = z.infer<typeof pmIdeaSnapshotSchema>;

export const pmProjectSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  status: z.enum(PM_PROJECT_STATUSES),
  bankIdeaId: z.string().nullable(),
  ideaTitle: z.string().nullable(),
  openDecisions: z.number().int(),
  taskCounts: z.object({ total: z.number().int(), done: z.number().int() }),
  activeJob: pmActiveJobSchema.nullable(),
  archivedAt: isoDate.nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type PmProjectSummaryDto = z.infer<typeof pmProjectSummarySchema>;

export const pmProjectSchema = pmProjectSummarySchema.extend({
  command: z.string(),
  objective: z.string(),
  durationDays: z.number().int().nullable(),
  ideaSnapshot: pmIdeaSnapshotSchema.nullable(),
  /** When execution started (delegation approved). */
  startedAt: isoDate.nullable(),
  closedAt: isoDate.nullable(),
});
export type PmProjectDto = z.infer<typeof pmProjectSchema>;

export const PM_DOCUMENT_STATUSES = ['pending', 'approved', 'superseded'] as const;
export type PmDocumentStatus = (typeof PM_DOCUMENT_STATUSES)[number];

const documentBase = {
  id: z.string(),
  version: z.number().int(),
  status: z.enum(PM_DOCUMENT_STATUSES),
  /** `edited` = changed by the owner before approval. */
  source: z.enum(['ai', 'edited']),
  revisionNote: z.string().nullable(),
  createdAt: isoDate,
  decidedAt: isoDate.nullable(),
};
export const pmCharterSchema = z.object({ ...documentBase, content: pmCharterContentSchema });
export type PmCharterDto = z.infer<typeof pmCharterSchema>;
export const pmDelegationPlanSchema = z.object({
  ...documentBase,
  content: pmDelegationContentSchema,
});
export type PmDelegationPlanDto = z.infer<typeof pmDelegationPlanSchema>;
export const pmReportSchema = z.object({ ...documentBase, content: pmReportContentSchema });
export type PmReportDto = z.infer<typeof pmReportSchema>;

export const PM_MANDATE_STATUSES = ['awaiting_department', 'in_progress', 'completed'] as const;
export type PmMandateStatus = (typeof PM_MANDATE_STATUSES)[number];
export const PM_MANDATE_STATUS_LABELS: Record<PmMandateStatus, string> = {
  awaiting_department: 'Menunggu departemen',
  in_progress: 'Dikerjakan departemen',
  completed: 'Selesai',
};

export const pmMandateSchema = z.object({
  id: z.string(),
  department: z.enum(PM_DEPARTMENTS),
  summary: z.string(),
  scope: z.string(),
  deliverables: z.array(z.string()),
  successCriteria: z.array(z.string()),
  deadlineDay: z.number().int().nullable(),
  /** The owner changed it; the AI is rewriting its instruction. */
  instructionStale: z.boolean(),
  status: z.enum(PM_MANDATE_STATUSES),
  /** Where the department's work stands (Social Media: its campaign); null = not started. */
  progress: z
    .object({
      /** SmCampaignStatus of the department's campaign. */
      campaignStatus: z.string(),
      published: z.number().int(),
      /** Contents not cancelled. */
      total: z.number().int(),
      /** Videos waiting for the owner's review. */
      review: z.number().int(),
      /** Postponed / failed contents waiting for the owner. */
      issues: z.number().int(),
    })
    .nullable(),
  createdAt: isoDate,
});
export type PmMandateDto = z.infer<typeof pmMandateSchema>;
export type PmMandateProgress = NonNullable<PmMandateDto['progress']>;

export const pmTaskSchema = z.object({
  id: z.string(),
  ref: z.string(),
  title: z.string(),
  summary: z.string(),
  why: z.string(),
  outcome: z.string(),
  ownerSteps: z.array(z.string()),
  /** Instruction for the executing AI. */
  description: z.string(),
  /** The owner changed it; the AI is rewriting its instruction (task waits). */
  instructionStale: z.boolean(),
  assignee: z.enum(PM_ASSIGNEES),
  department: z.enum(PM_DEPARTMENTS).nullable(),
  dependsOn: z.array(z.string()),
  dueDay: z.number().int().nullable(),
  status: z.enum(PM_TASK_STATUSES),
  /** Every HQ result version, oldest first; the last one is current. */
  results: z.array(pmTaskResultSchema),
  note: z.string(),
  errorMessage: z.string().nullable(),
  updatedAt: isoDate,
  completedAt: isoDate.nullable(),
});
export type PmTaskDto = z.infer<typeof pmTaskSchema>;

export const pmDecisionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  projectTitle: z.string(),
  projectStatus: z.enum(PM_PROJECT_STATUSES),
  kind: z.enum(PM_DECISION_KINDS),
  /** Charter / plan / report document id, or task id. */
  refId: z.string(),
  title: z.string(),
  status: z.enum(['open', 'resolved']),
  resolution: z.enum(PM_DECISION_RESOLUTIONS).nullable(),
  createdAt: isoDate,
  resolvedAt: isoDate.nullable(),
  /** Scheduled publish time, for social content decisions. */
  dueAt: isoDate.nullable(),
});
export type PmDecisionDto = z.infer<typeof pmDecisionSchema>;

export const pmProjectListResponseSchema = z.object({ items: z.array(pmProjectSummarySchema) });
export type PmProjectListResponse = z.infer<typeof pmProjectListResponseSchema>;

export const pmProjectResponseSchema = z.object({ project: pmProjectSchema });
export type PmProjectResponse = z.infer<typeof pmProjectResponseSchema>;

export const pmProjectDetailResponseSchema = z.object({
  project: pmProjectSchema,
  /** Newest version first. */
  charters: z.array(pmCharterSchema),
  delegationPlans: z.array(pmDelegationPlanSchema),
  reports: z.array(pmReportSchema),
  mandates: z.array(pmMandateSchema),
  tasks: z.array(pmTaskSchema),
  decisions: z.array(pmDecisionSchema),
  /** Latest AI jobs of the project, newest first. */
  jobs: z.array(pmJobSchema),
});
export type PmProjectDetailResponse = z.infer<typeof pmProjectDetailResponseSchema>;

export const pmDecisionListResponseSchema = z.object({ items: z.array(pmDecisionSchema) });
export type PmDecisionListResponse = z.infer<typeof pmDecisionListResponseSchema>;

export const pmDecisionCountResponseSchema = z.object({ open: z.number().int() });
export type PmDecisionCountResponse = z.infer<typeof pmDecisionCountResponseSchema>;

/** Bank Idea list: how many projects follow up each idea. */
export const pmIdeaLinksResponseSchema = z.object({
  items: z.array(z.object({ bankIdeaId: z.string(), projects: z.number().int() })),
});
export type PmIdeaLinksResponse = z.infer<typeof pmIdeaLinksResponseSchema>;

// ---- Draft from a command ("Perintah" → judul, goal, objektif, durasi) ------------------

export const startPmDraftRequestSchema = z.object({
  command: requiredText(PM_COMMAND_MAX_LENGTH, 'Perintah'),
  bankIdeaId: z.uuid('ID ide tidak valid').nullable().default(null),
});
export type StartPmDraftRequest = z.input<typeof startPmDraftRequestSchema>;

export const pmDraftResultSchema = z.object({
  title: z.string(),
  goal: z.string(),
  objective: z.string(),
  durationDays: z.number().int().nullable(),
  /** Points the owner should know (ambiguities, what becomes a manual task, …). */
  notes: z.array(z.string()),
});
export type PmDraftResult = z.infer<typeof pmDraftResultSchema>;

export const PM_DRAFT_STATUSES = ['queued', 'running', 'done', 'failed', 'cancelled'] as const;
export type PmDraftStatus = (typeof PM_DRAFT_STATUSES)[number];

export const pmDraftSchema = z.object({
  id: z.string(),
  status: z.enum(PM_DRAFT_STATUSES),
  /** While queued: what the AI is busy with. */
  waitingFor: z.object({ label: z.string(), since: isoDate }).nullable(),
  result: pmDraftResultSchema.nullable(),
  error: z.string().nullable(),
});
export type PmDraftDto = z.infer<typeof pmDraftSchema>;

export const pmDraftResponseSchema = z.object({ draft: pmDraftSchema });
export type PmDraftResponse = z.infer<typeof pmDraftResponseSchema>;
