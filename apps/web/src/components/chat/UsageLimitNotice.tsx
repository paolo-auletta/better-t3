import { useGT, useMessages } from "gt-react";
import type { TimestampFormat } from "@t3tools/contracts/settings";

import { useDeadlinePassed } from "../../hooks/useDeadline";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { TraceSignal } from "./TraceSignal";
import { WorkLogRow } from "./WorkLog";

/** Where a turn stopped at a usage limit. Only the icon carries the warning color. */
export function UsageLimitNotice({
  resetAt,
  timestampFormat,
  visibility,
}: {
  resetAt: string | null;
  timestampFormat: TimestampFormat;
  visibility: string | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const resetPassed = useDeadlinePassed(resetAt === null ? null : Date.parse(resetAt));
  // The time is the viewer's local time; the tooltip names the zone, read now since it can change.
  const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const time =
    resetAt === null
      ? null
      : formatUpcomingTimestamp(resetAt, timestampFormat, undefined, timeZone, m);
  return (
    <WorkLogRow
      data-v2-item-type="error"
      data-v2-item-visibility={visibility}
      wrapLabel
      icon={<TraceSignal pattern="stop" className="text-warning" />}
      label={
        <span className="flex flex-wrap items-center gap-x-3">
          <span>{gt`Usage limit reached`}</span>
          {time ? (
            <SharedTooltipTrigger
              render={<span className="text-muted-foreground/60 tabular-nums" />}
              label={`${time} (${timeZone})`}
            >
              {resetPassed ? gt`Reset ${{ time }}` : gt`Resets ${{ time }}`}
            </SharedTooltipTrigger>
          ) : null}
        </span>
      }
    />
  );
}
