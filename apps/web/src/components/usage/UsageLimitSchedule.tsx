import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  displayLimitWindows,
  type LimitPool,
  paceRemainingPercent,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import { cursorUsageWindowDetails, formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { useGT, useLocale, useMessages } from "gt-react";

import { useClientSettings, usePrimarySettings } from "../../hooks/useSettings";
import { resolveHour12 } from "../../timestampFormat";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { UsageMeter } from "../chat/UsageMeter";
import { providerClients } from "../settings/providerDriverMeta";
import { barColor } from "./UsageLimits";
import { AccountName, CreditCount, LimitTrigger } from "./UsageLimitAccount";

/** Every account's limits as what comes back next. Accounts reset apart, so each has its own line. */
export function UsageLimitSchedule({
  pools,
  now,
}: {
  readonly pools: readonly LimitPool[];
  readonly now: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const entries = pools.flatMap((pool) =>
    displayLimitWindows(pool).flatMap((window) =>
      window.members.map((member) => {
        const reset = window.resets.find((entry) => entry.member === member);
        return {
          pool,
          member,
          reset,
          kind: window.kind,
          at: reset && reset.at > now ? reset.at : null,
          label:
            (pool.driver === "cursor"
              ? cursorUsageWindowDetails(window.id, pool, m)?.label
              : null) ?? window.label,
        };
      }),
    ),
  );
  const byReset = entries.toSorted((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const longer = byReset.filter((entry) => entry.kind !== "session");
  const columns = [
    { title: gt`Session`, entries: byReset.filter((entry) => entry.kind === "session") },
    {
      title: longer.every((entry) => entry.kind === "weekly") ? gt`Weekly` : gt`Longer windows`,
      entries: longer,
    },
  ].filter((column) => column.entries.length > 0);
  return (
    <div className="grid items-start gap-x-12 gap-y-10 @4xl/usage-page:grid-cols-2">
      {columns.map((column) => (
        <section key={column.title} className="flex min-w-0 flex-col gap-3">
          <h2 className="border-b border-border pb-2.5 text-sm font-medium text-foreground">
            {column.title}
          </h2>
          <ol className="relative flex flex-col gap-2 before:absolute before:inset-y-3 before:left-22 before:w-px before:bg-border">
            {column.entries.map((entry) => (
              <ScheduleEntry
                key={`${entry.member.account.key}:${entry.member.window.kind}:${entry.member.window.id}`}
                {...entry}
                now={now}
                // Said once: the column may already be named after this window.
                label={entry.label === column.title ? null : entry.label}
              />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function ScheduleEntry({
  pool,
  member,
  reset,
  at,
  label,
  now,
}: {
  readonly pool: LimitPool;
  readonly member: LimitPool["windows"][number]["members"][number];
  readonly reset: LimitPool["windows"][number]["resets"][number] | undefined;
  readonly at: number | null;
  readonly label: string | null;
  readonly now: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const hour12 = usePrimarySettings((settings) => resolveHour12(settings.timestampFormat));
  const { account, window } = member;
  const provider = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  const color = normalizeProviderAccentColor(account.accentColor) ?? barColor(pool.driver);
  const displayed = usageLimitDisplayPercent(remainingPercent(window), showUsed);
  const timeLeft = paceRemainingPercent(window, now);
  const pace = timeLeft === null ? null : usageLimitDisplayPercent(timeLeft, showUsed);
  const clock =
    at === null
      ? null
      : new Intl.DateTimeFormat(
          locale,
          at - now < 86_400_000
            ? { hour: "numeric", minute: "2-digit", hour12 }
            : { month: "short", day: "numeric" },
        ).format(at);
  return (
    <li className="grid grid-cols-[4.5rem_2rem_minmax(0,1fr)] items-center">
      <span className="flex flex-col gap-0.5 text-xs tabular-nums">
        <span className="text-sm text-foreground">
          {at === null ? "-" : formatDuration(at - now, m)}
        </span>
        <span className="text-muted-foreground">{clock}</span>
      </span>
      <span
        aria-hidden
        className="relative ms-3 size-2 rounded-full ring-4 ring-background"
        style={{ backgroundColor: color }}
      />
      <LimitTrigger
        account={account}
        window={window}
        reset={reset}
        now={now}
        className="flex w-full flex-col gap-3 rounded-xl border border-border/70 px-3 pt-2.5 pb-3.5"
      >
        <span className="flex min-w-0 items-center gap-2 text-sm">
          <ProviderInstanceIcon
            driverKind={pool.driver}
            displayName={provider}
            indicatorBackground="var(--background)"
            className="size-4"
            iconClassName="size-4 text-foreground/80"
          />
          <span className="shrink-0 font-medium text-foreground">{provider}</span>
          {pool.accounts.length > 1 ? (
            <AccountName account={account} className="min-w-0 truncate text-muted-foreground" />
          ) : null}
          {label ? <span className="shrink-0 text-xs text-muted-foreground">{label}</span> : null}
          <CreditCount account={account} />
          <span className="ms-auto shrink-0 text-foreground tabular-nums">
            {showUsed ? gt`${{ used: displayed }}% used` : gt`${{ remaining: displayed }}% left`}
          </span>
        </span>
        <span className="relative h-2.5 rounded-xs" style={{ color }}>
          <UsageMeter fill={displayed} track />
          {pace === null
            ? null
            : ["-top-1.5", "-bottom-1.5"].map((edge) => (
                <span
                  key={edge}
                  aria-hidden
                  className={`absolute h-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground ${edge}`}
                  style={{ left: `clamp(1px, ${pace}%, calc(100% - 1px))` }}
                />
              ))}
        </span>
      </LimitTrigger>
    </li>
  );
}
