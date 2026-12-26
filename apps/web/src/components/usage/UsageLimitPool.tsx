import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { forecastLimits, type LimitForecast, type UsageSpan } from "@t3tools/shared/limitForecast";
import {
  displayLimitWindows,
  type LimitPool,
  type LimitPoolWindow,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import { cursorUsageWindowDetails, formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { part, plural, useGT, useLocale, useMessages } from "gt-react";
import type { ReactNode } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { useLimitHistory } from "../../state/limitHistory";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { AccountName, CreditCount, LimitTrigger } from "./UsageLimitAccount";
import { formatRate, UsageLimitChart, useMomentFormat } from "./UsageLimitChart";
import { barColor } from "./UsageLimits";
import type { UsageLimitsView } from "./usagePagePreferences";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** How much of the past and the future a window of each kind is worth looking at. */
const RANGE: Record<LimitPoolWindow["kind"], { readonly back: number; readonly ahead: number }> = {
  session: { back: 12 * HOUR, ahead: 18 * HOUR },
  weekly: { back: 4 * DAY, ahead: 7 * DAY },
  monthly: { back: 14 * DAY, ahead: 30 * DAY },
  other: { back: 4 * DAY, ahead: 7 * DAY },
};
export const LIMIT_HISTORY_DAYS = 16;
export const LIMIT_VIEW_BACK_MS = RANGE.weekly.back;
const FACTOR: Record<UsageLimitsView["future"], number> = {
  same: 1,
  double: 2,
  half: 0.5,
  none: 0,
};
/** A limit on some models only; the provider's own limit speaks for it. */
const isScoped = ({ id }: LimitPoolWindow) => id.startsWith("seven_day_");

/** The provider's limit of the wanted length, or the closest it has. */
function mainWindow(pool: LimitPool, wanted: UsageLimitsView["window"]) {
  const windows = displayLimitWindows(pool);
  const order =
    wanted === "session"
      ? (["session", "weekly", "monthly", "other"] as const)
      : (["weekly", "monthly", "other", "session"] as const);
  for (const kind of order) {
    const ofKind = windows.filter((window) => window.kind === kind);
    const found = ofKind.find((window) => !isScoped(window)) ?? ofKind[0];
    if (found) return found;
  }
  return undefined;
}

function Figure({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground tabular-nums">{children}</dd>
    </div>
  );
}

function Figures({
  forecast,
  until,
  now,
  isIdle,
}: {
  readonly forecast: LimitForecast;
  readonly until: number;
  readonly now: number;
  readonly isIdle: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const formatMoment = useMomentFormat(now);
  const { emptyAt, nextReset, burnPerHour } = forecast;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2">
      <Figure label={gt`Runs out`}>
        {emptyAt === null ? (
          isIdle ? (
            gt`Not at this rate`
          ) : (
            gt`Not by ${{ moment: formatMoment(until, until - now > DAY) }}`
          )
        ) : (
          <span className="text-warning-foreground">
            {emptyAt <= now ? gt`Now` : formatMoment(emptyAt)}
          </span>
        )}
      </Figure>
      {nextReset ? (
        <Figure label={gt`Next reset`}>
          {nextReset.restores >= 1 ? `+${Math.round(nextReset.restores)}% ` : null}
          <span className="font-normal">{formatMoment(nextReset.at)}</span>
        </Figure>
      ) : null}
      <Figure label={gt`Burn rate`}>{gt`${{ rate: formatRate(burnPerHour, locale) }}%/h`}</Figure>
    </dl>
  );
}

function AccountRows({ pool, now }: { readonly pool: LimitPool; readonly now: number }) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const windows = displayLimitWindows(pool);
  const labelFor = (window: LimitPoolWindow) =>
    pool.driver === "cursor"
      ? (cursorUsageWindowDetails(window.id, pool, m)?.label ?? window.label)
      : window.label;
  return (
    <div className="flex flex-col gap-1 border-t border-border/60 pt-3">
      {pool.accounts.map((account, row) => {
        const color = normalizeProviderAccentColor(account.accentColor) ?? barColor(pool.driver);
        return (
          <div
            key={account.key}
            className="grid items-center gap-x-4 gap-y-1 @2xl/usage-page:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]"
          >
            <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
              <AccountName account={account} className="min-w-0 truncate" />
              <CreditCount account={account} />
            </span>
            {/* A lone limit leaves room beside it for its popover. */}
            <div
              className={cn(
                "-mx-2 grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-x-4",
                windows.length === 1 && "max-w-md",
              )}
            >
              {windows.map((window) => {
                const column = window.columns[row];
                if (!column?.window) {
                  return (
                    <span key={window.id} className="px-2 py-1.5 text-xs text-muted-foreground">
                      {window.kind === "monthly" && account.limits.zeroSpendCap
                        ? `${labelFor(window)} · ${gt`$0 cap`}`
                        : null}
                    </span>
                  );
                }
                const remaining = remainingPercent(column.window);
                const reset = window.resets.find((entry) => entry.member === column);
                return (
                  <LimitTrigger
                    key={`${window.kind}:${window.id}`}
                    account={account}
                    window={column.window}
                    reset={reset}
                    now={now}
                    className="flex flex-col gap-1.5 px-2 py-1.5 text-xs tabular-nums"
                  >
                    <span className="flex items-baseline justify-between gap-2 text-muted-foreground">
                      <span className="min-w-0 truncate">
                        {labelFor(window)}{" "}
                        <span
                          className={cn(
                            "font-medium",
                            remaining === 0 ? "text-destructive-foreground" : "text-foreground",
                          )}
                        >
                          {usageLimitDisplayPercent(remaining, showUsed)}%
                        </span>
                      </span>
                      <span className="shrink-0">
                        {reset
                          ? reset.at > now
                            ? formatDuration(reset.at - now, m)
                            : gt`resets now`
                          : null}
                      </span>
                    </span>
                    <span className="relative h-1 overflow-hidden rounded-full bg-foreground/10">
                      <span
                        className="absolute inset-y-0 left-0 rounded-full forced-colors:bg-[Highlight]!"
                        style={{
                          width: `${usageLimitDisplayPercent(remaining, showUsed)}%`,
                          backgroundColor: color,
                        }}
                      />
                    </span>
                  </LimitTrigger>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function UsageLimitPool({
  pool,
  view,
  usage,
  now,
  aside,
}: {
  readonly pool: LimitPool;
  readonly view: UsageLimitsView;
  /** What this provider spent lately, to fill in the time before the first reading. */
  readonly usage: readonly UsageSpan[];
  readonly now: number;
  readonly aside?: ReactNode;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const historyOf = useLimitHistory();
  const gt = useGT();
  const name = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  const main = mainWindow(pool, view.window);
  if (!main) return null;
  const { back, ahead } = RANGE[main.kind];
  const since = now - back;
  const until = now + ahead;
  const forecast = forecastLimits({
    accounts: main.members.map(({ account, window }) => ({
      key: account.key,
      now: {
        at: now,
        remaining: 100 - window.usedPercent,
        resetsAt: window.resetsAt ? Date.parse(window.resetsAt) : null,
      },
      periodMs: window.windowDurationMins ? window.windowDurationMins * MINUTE : null,
      samples: historyOf(account.key, window.id),
    })),
    usage,
    now,
    since,
    until,
    burnHours: view.burnHours,
    factor: FACTOR[view.future],
  });
  const { capacity, current } = forecast;
  const headline = Math.round(showUsed ? capacity - current : current);
  const count = main.members.length;
  return (
    <section
      aria-label={name}
      className="flex flex-col gap-4 rounded-2xl border bg-card p-4 @2xl/usage-page:p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
            <ProviderInstanceIcon
              driverKind={pool.driver}
              displayName={name}
              iconClassName="size-4"
            />
            {name}
            <span className="font-normal text-muted-foreground">
              {main.label}
              {count > 1
                ? ` · ${gt`${plural(
                    { count },
                    {
                      one: part`${{ count }} account`,
                      other: part`${{ count }} accounts`,
                    },
                  )}`}`
                : null}
            </span>
            {aside}
          </h2>
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className="text-4xl leading-none font-semibold tracking-tight text-foreground">
              {headline}%
            </span>
            <span className="text-sm text-muted-foreground">
              {showUsed
                ? count > 1
                  ? gt`used of ${{ capacity }}%`
                  : gt`used`
                : count > 1
                  ? gt`left of ${{ capacity }}%`
                  : gt`left`}
            </span>
          </p>
        </div>
        <Figures
          forecast={forecast}
          until={until}
          now={now}
          isIdle={forecast.burnPerHour === 0 || view.future === "none"}
        />
      </div>
      <UsageLimitChart
        forecast={forecast}
        accounts={main.members.map(({ account }) => account)}
        chart={view.chart}
        showUsed={showUsed}
        color={barColor(pool.driver)}
        now={now}
        since={since}
        until={until}
      />
      <AccountRows pool={pool} now={now} />
    </section>
  );
}
