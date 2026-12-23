import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/shell";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import { promptTitle } from "@t3tools/client-runtime/state/subagentRuntime";
import type { TurnChanges } from "@t3tools/client-runtime/state/thread-repositories";
import type { ThreadSubagentsOverview } from "@t3tools/client-runtime/state/thread-subagents";
import { turnItemIsWorkspacePreparation } from "@t3tools/client-runtime/state/turn-item-presentation";
import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import type { EnvironmentId, RunId } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { BotIcon, CheckIcon, CircleAlertIcon, FileDiffIcon, TerminalIcon } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";

import { tickTextContent } from "~/lib/tickTextContent";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { AgentElapsed } from "./AgentElapsed";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { ActivitySpinner } from "./StatusDockCard";
import { toSubagentElapsedInput } from "./threadSubagentsPanel.logic";
import { formatWorkingTimerNow } from "./TimelineWorkGroupRows.logic";

/** What the thread is busy with, and what its latest run has made so far. */
export interface ThreadDockActivity {
  readonly working: boolean;
  /** Named instead of "Working", such as the provider that is starting. */
  readonly label: string | null;
  readonly startedAt: string | null;
  readonly completed: boolean;
  readonly runId: RunId | null;
  readonly current: ThreadStructureVisibleTurnItem["item"] | null;
  readonly agents: ThreadSubagentsOverview["rows"];
  readonly changes: TurnChanges | null;
  readonly onAgents: () => void;
  readonly onChanges: (() => void) | undefined;
}

const MAX_AGENT_ROWS = 4;

/** Shows a step only once it has lasted, so a burst of short ones does not flicker by. */
function SustainedStep({ step, fallback }: { step: string; fallback: ReactNode }) {
  const [ready, setReady] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publish only steps that outlast the dwell time
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  return ready ? <span data-activity="step">{step}</span> : fallback;
}

function Diff({ totals }: { totals: TurnChanges["totals"] }) {
  return (
    <span className="flex shrink-0 gap-1 tabular-nums" dir="ltr">
      <span className="text-success">+{totals.additions}</span>
      <span className="text-destructive">−{totals.deletions}</span>
    </span>
  );
}

/**
 * The working pill: what the agent does and for how long. A press opens the command it runs, the
 * files it changed and its agents. Once done, it sums the run up for a moment.
 */
export function ThreadDockActivityFace({
  activity,
  environmentId,
  done,
}: {
  activity: ThreadDockActivity;
  environmentId: EnvironmentId;
  done: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const ref = useRef<HTMLDivElement>(null);
  const [toggled, setToggled] = useState(false);
  const { agents, changes, current, startedAt } = activity;
  const command =
    !done &&
    activity.label === null &&
    current?.type === "command_execution" &&
    !turnItemIsWorkspacePreparation(current)
      ? commandDisplayText(current.input)
      : null;
  const step =
    done || activity.label !== null
      ? null
      : current?.type === "reasoning"
        ? gt`Thinking`
        : current?.type === "assistant_message"
          ? gt`Writing`
          : null;
  const detail = command !== null || changes !== null || agents.length > 0;
  const open = toggled && detail;
  const closeOnOutsidePress = useEffectEvent((event: PointerEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (ref.current?.closest('[data-activity="frame"]')?.contains(target)) return;
    // Its own tooltips render in portals.
    if (target.closest("[data-base-ui-portal]")) return;
    setToggled(false);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for presses outside the open panel
  useEffect(() => {
    const ownerDocument = ref.current?.ownerDocument;
    if (!open || !ownerDocument) return;
    ownerDocument.addEventListener("pointerdown", closeOnOutsidePress, true);
    return () => ownerDocument.removeEventListener("pointerdown", closeOnOutsidePress, true);
  }, [open]);

  const files = changes?.totals.count ?? 0;
  const fileLabel = files === 1 ? gt`1 file changed` : gt`${{ count: files }} files changed`;
  const working = activity.label ?? gt({ context: "the agent is working" })`Working`;
  const label = !done
    ? working
    : changes
      ? fileLabel
      : agents.length === 1
        ? gt`1 agent`
        : gt`${{ count: agents.length }} agents`;
  return (
    <div
      ref={ref}
      data-thread-status={done ? "done" : "working"}
      data-expanded={open ? (command === null ? "" : "wide") : undefined}
    >
      {open ? (
        <div data-activity="details">
          {command === null ? null : (
            <div data-activity="command">
              <TerminalIcon aria-hidden />
              <SharedTooltipTrigger
                render={
                  <code dir="ltr" className="truncate">
                    {command}
                  </code>
                }
                label={
                  <code className="line-clamp-6 whitespace-pre-wrap wrap-anywhere">{command}</code>
                }
              />
            </div>
          )}
          {changes ? (
            <button
              type="button"
              data-activity="row"
              disabled={!activity.onChanges}
              onClick={activity.onChanges}
            >
              <FileDiffIcon aria-hidden />
              <span className="truncate">
                {files === 1 ? (changes.rootFiles[0]?.path ?? fileLabel) : fileLabel}
              </span>
              <span className="ms-auto">
                <Diff totals={changes.totals} />
              </span>
            </button>
          ) : null}
          {agents
            .slice(0, agents.length > MAX_AGENT_ROWS ? MAX_AGENT_ROWS - 1 : MAX_AGENT_ROWS)
            .map((row) => {
              const agent = row.subagent;
              const title = formatSubagentDisplayTitle(
                row.workflowGroup?.workflow.workflowName ||
                  row.childShell?.title?.trim() ||
                  agent?.title?.trim() ||
                  (agent?.prompt.trim() && promptTitle(agent.prompt)) ||
                  gt`Subagent`,
              );
              return (
                <button key={row.key} type="button" data-activity="row" onClick={activity.onAgents}>
                  {agent?.driver ? (
                    <ProviderInstanceIcon
                      driverKind={agent.driver}
                      displayName={agent.driver}
                      showBadge={false}
                      size="compact"
                    />
                  ) : (
                    <BotIcon aria-hidden />
                  )}
                  <span className="truncate">{title}</span>
                  <span className="ms-auto shrink-0 text-2xs text-muted-foreground">
                    <AgentElapsed agent={toSubagentElapsedInput(row)} />
                  </span>
                  {row.active ? (
                    <Spinner size="xs" />
                  ) : row.status === "completed" ? (
                    <CheckIcon aria-hidden />
                  ) : (
                    <CircleAlertIcon aria-label={row.status} />
                  )}
                </button>
              );
            })}
          {agents.length > MAX_AGENT_ROWS ? (
            <button
              type="button"
              data-activity="row"
              className="text-muted-foreground"
              onClick={activity.onAgents}
            >
              {gt`View all ${{ count: agents.length }} agents`}
            </button>
          ) : null}
        </div>
      ) : null}
      <div data-activity="summary">
        <button
          type="button"
          data-activity="main"
          disabled={!detail}
          aria-expanded={detail ? open : undefined}
          onClick={() => setToggled(!open)}
        >
          {!done ? (
            <ActivitySpinner />
          ) : changes ? (
            <FileDiffIcon aria-hidden />
          ) : (
            <BotIcon aria-hidden />
          )}
          <span key={label} className="max-w-72 truncate">
            {step !== null && !open ? (
              <SustainedStep key={step} step={step} fallback={label} />
            ) : (
              label
            )}
          </span>
          {done ? (
            changes ? (
              <Diff totals={changes.totals} />
            ) : null
          ) : startedAt ? (
            <span
              key={startedAt}
              ref={tickTextContent(() => formatWorkingTimerNow(startedAt, environmentId, m), true)}
              data-activity="elapsed"
              className="text-muted-foreground tabular-nums"
            />
          ) : null}
        </button>
      </div>
    </div>
  );
}
