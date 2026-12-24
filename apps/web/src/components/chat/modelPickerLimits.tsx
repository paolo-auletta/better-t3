import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { type LimitPoolWindow, usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { formatDuration, limitsNotice } from "@t3tools/shared/usageLimitsCopy";
import { useGT, useMessages } from "gt-react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { EMPTY_SERVER_PROVIDERS, serverEnvironment } from "../../state/server";
import { limitReading, limitTone, type UsageTone } from "./ThreadDetailsUsage";
import { nextPoolReset, resolveThreadDetailsLimits } from "./ThreadDetailsUsage.logic";

interface ModelLimit {
  /** What is left, or used when Settings asks for that. */
  readonly percent: number;
  readonly tone: UsageTone;
  readonly label: string;
  readonly resetsAt: string | null;
}

function resetOf(window: ServerProviderUsageWindow | LimitPoolWindow, now: number) {
  return "members" in window
    ? (nextPoolReset(window, now)?.member.window.resetsAt ?? null)
    : (window.resetsAt ?? null);
}

/** Reads the limit a model would hit first, on the account its picker row runs on. */
export function useModelLimits(environmentId: EnvironmentId | null) {
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const providers = config?.providers ?? EMPTY_SERVER_PROVIDERS;
  const sources = config?.usageLimitSources ?? [];
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const now = Date.parse(`${useNowMinute()}:00Z`);
  const read = (instanceId: ProviderInstanceId, model: string): ModelLimit | null => {
    const limits = resolveThreadDetailsLimits(instanceId, model, providers, sources, now);
    if (!limits) return null;
    if (limits.kind === "instance" && limitsNotice(limits.limits) !== null) return null;
    const windows = limits.kind === "pool" ? limits.windows : limits.limits.windows;
    const readings = windows.map((window) => limitReading(window, now, showUsed));
    if (readings.length === 0) return null;
    const tightest = readings.reduce((low, reading) => (reading.left < low.left ? reading : low));
    return {
      percent: usageLimitDisplayPercent(tightest.left, showUsed),
      // The color says how little is left; the pace belongs to the usage views.
      tone: limitTone(tightest.left, false),
      label: tightest.window.label,
      resetsAt: resetOf(tightest.window, now),
    };
  };
  return { read, showUsed, now };
}

/** Under the list: which limit the selected model's number is, and when it starts over. */
export function ModelPickerLimitFooter(props: {
  environmentId: EnvironmentId | null;
  instanceId: ProviderInstanceId;
  model: string;
}) {
  const gt = useGT();
  const m = useMessages();
  const { read, showUsed, now } = useModelLimits(props.environmentId);
  const limit = read(props.instanceId, props.model);
  if (!limit) return null;
  const { percent, label } = limit;
  const resetIn = limit.resetsAt === null ? Number.NaN : Date.parse(limit.resetsAt) - now;
  return (
    <p className="w-0 min-w-full truncate border-t border-border/70 px-3 py-2 text-muted-foreground text-xs">
      {label}{" "}
      <span className={cn("tabular-nums", modelLimitColor(limit.tone))}>
        {showUsed ? gt`${{ used: percent }}% used` : gt`${{ left: percent }}% left`}
      </span>
      {resetIn > 0 ? `, ${gt`resets in ${{ duration: formatDuration(resetIn, m) }}`}` : null}
    </p>
  );
}

export function modelLimitColor(tone: UsageTone) {
  return tone === "error"
    ? "text-error-foreground"
    : tone === "warning"
      ? "text-warning-foreground"
      : undefined;
}
