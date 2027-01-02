import { captainStatusText, type CaptainStatus } from "@t3tools/client-runtime/state/captain";
import { T, useMessages } from "gt-react";

import { InlineButton } from "../ui/button";
import { TraceSignal } from "./TraceSignal";

/** What the pill says for a captain while anything is still going on, or went wrong. */
export function CaptainStatusLine(props: {
  readonly status: CaptainStatus;
  readonly onShowActivity: () => void;
}) {
  const m = useMessages();
  const { status } = props;
  const needsYou = status.kind === "threads" && status.needsYou;
  return (
    <div
      data-thread-status={status.kind === "working" ? "working" : "waiting"}
      data-captain-status={status.kind}
      data-activity="summary"
    >
      <span data-activity="main" role="status" className="tabular-nums">
        <TraceSignal
          className={needsYou ? "text-info-foreground" : undefined}
          pattern={
            status.kind === "working"
              ? status.label === null
                ? "work"
                : "busy"
              : status.kind === "unanswered"
                ? "stop"
                : needsYou
                  ? "ask"
                  : "wait"
          }
          live={status.kind === "working" || (status.kind === "threads" && !needsYou)}
        />
        <span className="max-w-96 truncate">{captainStatusText(status, m)}</span>
      </span>
      {status.kind === "unanswered" ? (
        <span className="flex h-8 shrink-0 items-center pe-3">
          <InlineButton tone="muted" onClick={props.onShowActivity}>
            <T>Show its activity</T>
          </InlineButton>
        </span>
      ) : null}
    </div>
  );
}
