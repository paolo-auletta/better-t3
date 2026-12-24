import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2PendingBackgroundTask,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import { isLiveSubagentTurnItem } from "@t3tools/client-runtime/state/subagentRuntime";
import * as DateTime from "effect/DateTime";

type SubagentItem = Extract<OrchestrationV2TurnItem, { type: "subagent" }>;

export interface WaitingSubagent {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly providerInstanceId: ProviderInstanceId | null;
  readonly startedAt: string | null;
}

/** Drops the opening parts a title shares with another one: "PR #12, Opus" beside "PR #12, Sol". */
export function shortSubagentName(title: string, others: ReadonlyArray<string>): string {
  const parts = title.split(", ");
  let shared = 0;
  for (const other of others) {
    if (other === title) continue;
    const otherParts = other.split(", ");
    let same = 0;
    while (same < parts.length && parts[same] === otherParts[same]) same += 1;
    shared = Math.max(shared, same);
  }
  return shared < parts.length ? parts.slice(shared).join(", ") : title;
}

function subagentTitle(item: SubagentItem | undefined, description: string | undefined): string {
  const title =
    item?.title?.trim() || description?.trim() || item?.prompt.trim().split("\n", 1)[0] || "";
  return formatSubagentDisplayTitle(title);
}

/** Every subagent at work: the ones an ended turn left running, and the live turn's own. */
export function deriveWaitingSubagents(
  environmentId: EnvironmentId,
  tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
  turnItems: ThreadStructure["turnItems"],
  runIsLive: boolean,
): {
  readonly agents: ReadonlyArray<WaitingSubagent>;
  /** The same subagents as background tasks, for the views that list those. */
  readonly tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>;
} {
  const items = turnItems.filter((item): item is SubagentItem => item.type === "subagent");
  const itemOf = (task: OrchestrationV2PendingBackgroundTask) =>
    items.findLast(
      (item) =>
        item.id === task.itemId ||
        item.subagentId === task.taskId ||
        (task.nativeItemId !== undefined &&
          (item.id === task.nativeItemId || item.nativeItemRef?.nativeId === task.nativeItemId)),
    );
  const pending = tasks
    .filter((task) => task.kind === "subagent")
    .map((task) => ({ task, item: itemOf(task) }));
  const known = new Set(pending.map(({ item }) => item?.subagentId));
  // An ended turn's subagents count only as tracked tasks: its items can miss their ending.
  const liveRunId = runIsLive
    ? turnItems.findLast((item) => item.runId !== null)?.runId
    : undefined;
  for (const item of items) {
    if (item.runId !== liveRunId || !isLiveSubagentTurnItem(item) || known.has(item.subagentId)) {
      continue;
    }
    known.add(item.subagentId);
    pending.push({
      task: {
        taskId: item.subagentId,
        itemId: item.id,
        kind: "subagent",
        description: subagentTitle(item, undefined),
        ...(item.childThreadId ? { childThreadId: item.childThreadId } : {}),
      },
      item,
    });
  }
  const titles = items.map((item) => subagentTitle(item, undefined));
  const seen = new Set<string>();
  const agents = pending.flatMap(({ task, item }): WaitingSubagent[] => {
    const threadId =
      item?.remoteChild?.threadId ??
      item?.childThreadId ??
      ("childThreadId" in task ? task.childThreadId : undefined) ??
      null;
    // Follow-ups queued to one thread are several tasks of one subagent.
    const id = threadId ?? task.taskId;
    if (seen.has(id)) return [];
    seen.add(id);
    const title = subagentTitle(item, task.description);
    return [
      {
        id,
        title,
        name: shortSubagentName(title, titles),
        environmentId: item?.remoteChild?.environmentId ?? environmentId,
        threadId,
        providerInstanceId:
          item?.providerInstanceId ??
          ("providerInstanceId" in task ? (task.providerInstanceId ?? null) : null),
        startedAt: item?.startedAt ? DateTime.formatIso(item.startedAt) : null,
      },
    ];
  });
  return { agents, tasks: pending.map(({ task }) => task) };
}
