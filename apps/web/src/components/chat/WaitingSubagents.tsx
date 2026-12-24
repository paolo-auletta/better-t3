import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2PendingBackgroundTask,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { SideThreadOpenIntent } from "@t3tools/client-runtime/side-thread";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import { isLiveSubagentTurnItem } from "@t3tools/client-runtime/state/subagentRuntime";
import * as DateTime from "effect/DateTime";
import { part, plural, useGT } from "gt-react";
import { Fragment } from "react";

import { useSideThreadTrigger } from "../../hooks/useSideThreadTrigger";
import { cn } from "~/lib/utils";
import { InlineButton } from "../ui/button";
import { SubagentProviderIcon } from "./SubagentProviderIcon";
import { useThreadNowDisclosure } from "./ThreadNow";

const NAMED_SUBAGENTS = 3;

type SubagentItem = Extract<OrchestrationV2TurnItem, { type: "subagent" }>;

export interface WaitingSubagent {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly providerInstanceId: ProviderInstanceId | null;
  readonly startedAtMs: number | null;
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
        startedAtMs: item?.startedAt ? DateTime.toEpochMillis(item.startedAt) : null,
      },
    ];
  });
  return { agents, tasks: pending.map(({ task }) => task) };
}

type OpenThread = (
  threadId: ThreadId,
  environmentId?: EnvironmentId,
  intent?: SideThreadOpenIntent,
) => void;

/** Names each subagent as a way into it; more than a few read as a count that opens the list. */
export function WaitingSubagentNames({
  agents,
  otherTasks,
  onOpenThread,
}: {
  readonly agents: ReadonlyArray<WaitingSubagent>;
  readonly otherTasks: number;
  readonly onOpenThread: OpenThread;
}) {
  const gt = useGT();
  const trigger = useSideThreadTrigger();
  const { open, setOpen, panelId } = useThreadNowDisclosure();
  const count = agents.length;
  const names =
    count > NAMED_SUBAGENTS
      ? [
          <InlineButton
            key="all"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
          >
            {gt`${plural({ count }, { one: part`${{ count }} subagent`, other: part`${{ count }} subagents` })}`}
          </InlineButton>,
        ]
      : agents.map((agent) => {
          const { threadId } = agent;
          const name = agent.name || gt`a subagent`;
          return (
            <span key={agent.id} className="whitespace-nowrap">
              <span className="me-1 inline-flex align-[-0.2em]">
                <SubagentProviderIcon
                  environmentId={agent.environmentId}
                  providerInstanceId={agent.providerInstanceId}
                  className="size-3.5!"
                />
              </span>
              {threadId === null ? (
                <span className="text-foreground">{name}</span>
              ) : (
                <InlineButton
                  aria-label={gt`Open subagent: ${{ title: agent.title }}`}
                  {...trigger((intent) => onOpenThread(threadId, agent.environmentId, intent))}
                >
                  <span
                    className={cn(
                      "inline-block truncate align-bottom",
                      count === 1 ? "max-w-[56ch]" : "max-w-[24ch]",
                    )}
                  >
                    {name}
                  </span>
                </InlineButton>
              )}
            </span>
          );
        });
  if (otherTasks > 0) {
    names.push(
      <span key="other">
        {gt`${plural({ count: otherTasks }, { one: part`${{ count: otherTasks }} other task`, other: part`${{ count: otherTasks }} other tasks` })}`}
      </span>,
    );
  }
  return names.map((name, index) => (
    <Fragment key={name.key}>
      {index === 0 ? null : index === names.length - 1 ? ` ${gt`and`} ` : ", "}
      {name}
    </Fragment>
  ));
}
