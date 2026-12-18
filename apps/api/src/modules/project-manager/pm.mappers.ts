import type {
  PmAiJobRow,
  PmDocumentRow,
  PmMandateRow,
  PmProjectRow,
  PmTaskRow,
} from '@ai-preneur/database';
import type {
  PmActiveJobDto,
  PmCharterContent,
  PmDecisionDto,
  PmDelegationContent,
  PmIdeaSnapshot,
  PmJobDto,
  PmMandateDto,
  PmProjectDto,
  PmProjectSummaryDto,
  PmReportContent,
  PmTaskDto,
  PmTaskResult,
} from '@ai-preneur/shared';

import type { ActiveJob, DecisionWithProject } from './pm.repository.js';

const iso = (date: Date | null): string | null => date?.toISOString() ?? null;

export interface ProjectExtras {
  openDecisions: number;
  taskCounts: { total: number; done: number };
  /** The job shown on the project: running first, else the first queued. */
  activeJob: ActiveJob | undefined;
}

export function toActiveJobDto(job: ActiveJob | undefined): PmActiveJobDto | null {
  if (!job) return null;
  return {
    id: job.id,
    kind: job.kind,
    taskId: job.taskId,
    status: job.status,
    queuePosition: job.queuePosition,
    startedAt: iso(job.startedAt),
    progress: job.progress,
    contentId: job.contentId,
  };
}

export const ideaSnapshotOf = (project: PmProjectRow): PmIdeaSnapshot | null =>
  (project.ideaSnapshot as PmIdeaSnapshot | null) ?? null;

export function toProjectSummary(
  project: PmProjectRow,
  extras: ProjectExtras,
): PmProjectSummaryDto {
  return {
    id: project.id,
    title: project.title,
    goal: project.goal,
    status: project.status,
    bankIdeaId: project.bankIdeaId,
    ideaTitle: ideaSnapshotOf(project)?.title ?? null,
    openDecisions: extras.openDecisions,
    taskCounts: extras.taskCounts,
    activeJob: toActiveJobDto(extras.activeJob),
    archivedAt: iso(project.archivedAt),
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function toProjectDto(project: PmProjectRow, extras: ProjectExtras): PmProjectDto {
  return {
    ...toProjectSummary(project, extras),
    command: project.command,
    objective: project.objective,
    durationDays: project.durationDays,
    ideaSnapshot: ideaSnapshotOf(project),
    startedAt: iso(project.startedAt),
    closedAt: iso(project.closedAt),
  };
}

export function toDocumentDto<T extends PmCharterContent | PmDelegationContent | PmReportContent>(
  doc: PmDocumentRow,
) {
  return {
    id: doc.id,
    version: doc.version,
    status: doc.status,
    source: doc.source,
    revisionNote: doc.revisionNote,
    createdAt: doc.createdAt.toISOString(),
    decidedAt: iso(doc.decidedAt),
    content: doc.content as T,
  };
}

export function toMandateDto(
  mandate: PmMandateRow,
  progress: PmMandateDto['progress'] = null,
): PmMandateDto {
  return {
    id: mandate.id,
    department: mandate.department,
    summary: mandate.summary,
    scope: mandate.scope,
    deliverables: mandate.deliverables,
    successCriteria: mandate.successCriteria,
    deadlineDay: mandate.deadlineDay,
    instructionStale: mandate.instructionStale,
    status: mandate.status,
    progress,
    createdAt: mandate.createdAt.toISOString(),
  };
}

export const taskResultsOf = (task: PmTaskRow): PmTaskResult[] =>
  Array.isArray(task.results) ? (task.results as PmTaskResult[]) : [];

export function toTaskDto(task: PmTaskRow): PmTaskDto {
  return {
    id: task.id,
    ref: task.ref,
    title: task.title,
    summary: task.summary,
    why: task.why,
    outcome: task.outcome,
    ownerSteps: task.ownerSteps,
    description: task.description,
    instructionStale: task.instructionStale,
    assignee: task.assignee,
    department: task.department,
    dependsOn: task.dependsOn,
    dueDay: task.dueDay,
    status: task.status,
    results: taskResultsOf(task),
    note: task.note,
    errorMessage: task.errorMessage,
    updatedAt: task.updatedAt.toISOString(),
    completedAt: iso(task.completedAt),
  };
}

export function toDecisionDto(decision: DecisionWithProject): PmDecisionDto {
  return {
    id: decision.id,
    projectId: decision.projectId,
    projectTitle: decision.projectTitle,
    projectStatus: decision.projectStatus,
    kind: decision.kind,
    refId: decision.refId,
    title: decision.title,
    status: decision.status,
    resolution: decision.resolution,
    createdAt: decision.createdAt.toISOString(),
    resolvedAt: iso(decision.resolvedAt),
    dueAt: iso(decision.dueAt),
  };
}

export function toJobDto(job: PmAiJobRow): PmJobDto {
  return {
    id: job.id,
    kind: job.kind,
    taskId: job.taskId,
    status: job.status,
    errorMessage: job.errorMessage,
    durationMs: job.durationMs,
    createdAt: job.createdAt.toISOString(),
    finishedAt: iso(job.finishedAt),
  };
}
