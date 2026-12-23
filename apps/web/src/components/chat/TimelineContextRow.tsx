import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { TraceSignal } from "./TraceSignal";
import { WorkLogRow } from "./WorkLog";

/** Where the agent's context changed hands or shrank: a mark, what happened, and a fading rule. */
export function TimelineContextRow({
  state,
  label,
  detail,
}: {
  state: "live" | "done" | "failed";
  label: ReactNode;
  detail?: ReactNode;
}) {
  const failed = state === "failed";
  return (
    <div className="py-1">
      <WorkLogRow
        icon={
          <TraceSignal
            pattern="wait"
            live={state === "live"}
            className={failed ? "text-destructive" : undefined}
          />
        }
        label={
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex min-w-0 flex-wrap items-center gap-x-3">
              <span className={cn("min-w-0", failed && "text-destructive")}>{label}</span>
              {detail}
            </span>
            <span
              aria-hidden
              className="h-px min-w-0 flex-1 bg-linear-to-r from-border to-transparent rtl:bg-linear-to-l"
            />
          </span>
        }
        wrapLabel
      />
    </div>
  );
}
