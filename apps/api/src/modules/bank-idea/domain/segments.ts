import {
  bankIdeaSegmentKey,
  type BankIdeaResearchResult,
  type BankIdeaRunDto,
  type BankIdeaTargetSegment,
} from '@ai-preneur/shared';

/** The segment a result's 9 criteria were computed for (older results: the first one). */
export function scoredSegmentOf(result: BankIdeaResearchResult): BankIdeaTargetSegment | undefined {
  const segments = result.targetSegments ?? [];
  return segments.find((s) => s.scored) ?? segments[0];
}

/**
 * Every target market the idea already has, from all successful versions, merged by
 * `bankIdeaSegmentKey` (the first wording seen is kept). Given to the next research so
 * the same segment keeps the same text across versions.
 */
export function existingSegments(runs: BankIdeaRunDto[]): string[] {
  const byKey = new Map<string, string>();
  for (const run of runs
    .filter((r) => r.status === 'succeeded' && r.result)
    .toSorted((a, b) => a.version - b.version)) {
    for (const segment of run.result!.targetSegments ?? []) {
      const key = bankIdeaSegmentKey(segment.segment);
      if (!byKey.has(key)) byKey.set(key, segment.segment);
    }
  }
  return [...byKey.values()];
}
