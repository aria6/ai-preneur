import { isUniqueViolation, type DatabaseExecutor, type PmAiJobRow } from '@ai-preneur/database';

import { conflict } from '../../core/errors.js';
import { startReadyBdCase } from './bd/bd.workflow.js';
import { createPmRepository } from './pm.repository.js';

/**
 * Workflow steps shared by the service (owner actions) and the worker (AI results).
 * Callers run them inside a transaction that has locked the project row.
 */

/** Queues an AI job; a duplicate (same thing already queued/running) is a conflict. */
export async function queueJob(
  tx: DatabaseExecutor,
  values: {
    projectId: string;
    kind: PmAiJobRow['kind'];
    taskId?: string | null;
    revisionNote?: string | null;
    requestedById: string | null;
  },
): Promise<void> {
  try {
    await createPmRepository(tx).insertJob({
      projectId: values.projectId,
      kind: values.kind,
      taskId: values.taskId ?? null,
      revisionNote: values.revisionNote ?? null,
      requestedById: values.requestedById,
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw conflict('AI sedang mengerjakan ini atau sudah ada di antrean.');
    throw error;
  }
}

/**
 * Queues every HQ task whose dependencies are resolved (done or cancelled), and starts
 * the Business Case of a business development mandate that is ready. Owner tasks are
 * ticked by hand; other department tasks wait for their department.
 * Returns how many tasks were queued.
 */
export async function advanceProject(
  tx: DatabaseExecutor,
  projectId: string,
  requestedById: string | null,
): Promise<number> {
  const repo = createPmRepository(tx);
  const project = await repo.findProject(projectId);
  if (!project || project.status !== 'running') return 0;

  const tasks = await repo.listTasks(projectId);
  const resolved = new Set(
    tasks.filter((task) => task.status === 'done' || task.status === 'cancelled').map((t) => t.ref),
  );
  let queued = 0;
  for (const task of tasks) {
    if (task.assignee !== 'hq' || task.status !== 'todo') continue;
    // The owner edited it: wait until the AI has rewritten its instruction.
    if (task.instructionStale) continue;
    if (!task.dependsOn.every((ref) => resolved.has(ref))) continue;
    await repo.updateTask(task.id, { status: 'queued', errorMessage: null });
    await queueJob(tx, { projectId, kind: 'task', taskId: task.id, requestedById });
    queued += 1;
  }
  // The business development mandate starts by itself once its prerequisites are done.
  if (await startReadyBdCase(tx, projectId)) queued += 1;
  return queued;
}
