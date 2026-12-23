import { useGT, useMessages } from "gt-react";
import { GaugeIcon } from "lucide-react";
import type { TimestampFormat } from "@t3tools/contracts/settings";

import { useDeadlinePassed } from "../../hooks/useDeadline";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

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
    <div
      className="my-1.5 flex w-fit max-w-full flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded-xl border border-border/60 bg-card px-3 py-2 text-sm"
      data-v2-item-type="error"
      data-v2-item-visibility={visibility}
    >
      <GaugeIcon aria-hidden className="size-4 shrink-0 text-warning" />
      <span className="text-foreground">{gt`Usage limit reached`}</span>
      {time ? (
        <SharedTooltipTrigger
          render={<span className="text-muted-foreground tabular-nums" />}
          label={`${time} (${timeZone})`}
        >
          {resetPassed ? gt`Reset ${{ time }}` : gt`Resets ${{ time }}`}
        </SharedTooltipTrigger>
      ) : null}
    </div>
  );
}
