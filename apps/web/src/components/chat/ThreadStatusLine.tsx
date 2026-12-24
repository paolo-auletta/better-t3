import { isIndefiniteSnooze, snoozeWakeLabel } from "@t3tools/client-runtime/state/thread-settled";
import { useGT, useMessages } from "gt-react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { Button } from "../ui/button";
import { TraceSignal } from "./TraceSignal";
import type { TracePattern } from "./TraceSignal.logic";

/** The thread's state after its last message, in the size and columns of a work row. */
export function ThreadStatusLine(props: {
  readonly pattern: TracePattern;
  readonly label: string;
  readonly actionLabel: string;
  readonly actionDisabled?: boolean;
  readonly onAction: () => void;
  // Set for clock-dependent labels to trigger updates.
  readonly clockMinute?: string;
}) {
  return (
    <div
      data-chat-thread-status-line="true"
      className="mx-auto flex w-full min-w-0 max-w-(--chat-content-max-width) items-center gap-1.5 ps-0.5 pb-2 text-sm leading-6 text-secondary-label"
    >
      <span aria-hidden className="flex w-4.5 shrink-0">
        <TraceSignal pattern={props.pattern} />
      </span>
      <span className="min-w-0 truncate">{props.label}</span>
      <Button
        className="ms-auto"
        size="xs"
        variant="ghost-muted"
        disabled={props.actionDisabled}
        onClick={props.onAction}
      >
        {props.actionLabel}
      </Button>
    </div>
  );
}

export function SnoozedThreadStatusLine(props: {
  readonly snoozedUntil: string | null;
  readonly isUnsnoozing: boolean;
  readonly actionDisabled: boolean;
  readonly onAction: () => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const nowMinute = useNowMinute();
  // Same rounding as the sidebar's snoozed shelf, so both read the same hour.
  const snoozeNow = `${nowMinute}:00.000Z`;
  const snoozeWake =
    props.snoozedUntil &&
    !isIndefiniteSnooze(props.snoozedUntil) &&
    Date.parse(props.snoozedUntil) > Date.parse(snoozeNow)
      ? snoozeWakeLabel(props.snoozedUntil, { now: snoozeNow }, messages)
      : null;
  return (
    <ThreadStatusLine
      pattern="wait"
      label={
        snoozeWake
          ? gt`Snoozed, ${{ remaining: snoozeWake }} left`
          : gt({ context: "thread status" })`Snoozed`
      }
      clockMinute={nowMinute}
      actionLabel={props.isUnsnoozing ? gt`Waking...` : gt`Wake now`}
      actionDisabled={props.actionDisabled}
      onAction={props.onAction}
    />
  );
}

export function SettledThreadStatusLine(props: {
  readonly settledAt: string | null;
  readonly isUnsettling: boolean;
  readonly actionDisabled: boolean;
  readonly onAction: () => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const nowMinute = useNowMinute();
  const nowMs = Date.parse(`${nowMinute}:00.000Z`);
  return (
    <ThreadStatusLine
      pattern="done"
      label={
        props.settledAt
          ? gt`Settled ${{ time: formatRelativeTimeLabel(props.settledAt, messages, nowMs) }}`
          : gt({ context: "thread status" })`Settled`
      }
      clockMinute={nowMinute}
      actionLabel={props.isUnsettling ? gt`Un-settling...` : gt`Un-settle`}
      actionDisabled={props.actionDisabled}
      onAction={props.onAction}
    />
  );
}
