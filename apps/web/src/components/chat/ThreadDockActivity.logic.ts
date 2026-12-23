import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/shell";
import type { ThreadCheckpointSummary } from "@t3tools/client-runtime/state/thread-checkpoints";
import { turnChanges } from "@t3tools/client-runtime/state/thread-repositories";
import type { ThreadSubagentsOverview } from "@t3tools/client-runtime/state/thread-subagents";
import type { RunId } from "@t3tools/contracts";

/** What the thread's run is on now, has changed and has delegated. */
export function threadDockRun(input: {
  readonly runId: RunId | null;
  readonly items: ReadonlyArray<ThreadStructureVisibleTurnItem>;
  readonly checkpoints: ReadonlyArray<ThreadCheckpointSummary>;
  readonly agents: ThreadSubagentsOverview["rows"];
}) {
  const { runId } = input;
  if (runId === null) return { current: null, changes: null, agents: [] };
  const checkpoint = input.checkpoints.findLast(
    (entry) => entry.runId === runId && entry.status !== "stale",
  );
  const changes = checkpoint ? turnChanges(checkpoint) : null;
  return {
    current:
      input.items.findLast(({ item }) => item.runId === runId && item.status === "running")?.item ??
      null,
    changes: changes && changes.totals.count > 0 ? changes : null,
    agents: input.agents.filter((row) => row.active || row.subagent?.runId === runId),
  };
}
