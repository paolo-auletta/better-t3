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
import { useGT, useLocale, useMessages } from "gt-react";
import type { ReactNode } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { useLimitHistory } from "../../state/limitHistory";
import { UsageMeter } from "../chat/UsageMeter";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { BurnHoursMenu, FutureUsageMenu } from "./UsageLimitControls";
import { AccountName, CreditCount, LimitTrigger } from "./UsageLimitAccount";
import { formatRate, UsageLimitChart, useMomentFormat } from "./UsageLimitChart";
import { barColor } from "./UsageLimits";
import { USAGE_GRID } from "./usageLayout";
import type { UsageLimitsView } from "./usagePagePreferences";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** How much of the past and the future a window of each kind is worth looking at. */
const RANGE: Record<LimitPoolWindow["kind"], { readonly back: number; readonly ahead: number }> = {
  session: { back: 12 * HOUR, ahead: 18 * HOUR },
  weekly: { back: 3 * DAY, ahead: 7 * DAY },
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

function Figure({
  label,
  detail,
  children,
}: {
  readonly label: string;
  readonly detail?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
        {label}
        {detail}
      </dt>
      <dd className="text-end text-sm font-medium text-foreground tabular-nums">{children}</dd>
    </div>
  );
}

function Figures({
  forecast,
  until,
  now,
  view,
  onViewChange,
}: {
  readonly forecast: LimitForecast;
  readonly until: number;
  readonly now: number;
  readonly view: UsageLimitsView;
  readonly onViewChange?: ((view: UsageLimitsView) => void) | undefined;
}) {
  const gt = useGT();
  const locale = useLocale();
  const formatMoment = useMomentFormat(now);
  const { emptyAt, nextReset, burnPerHour } = forecast;
  const isIdle = burnPerHour === 0 || view.future === "none";
  return (
    <dl className="flex flex-col divide-y divide-border/60 @4xl/usage-page:mt-auto @4xl/usage-page:mb-3">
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
      <Figure
        label={gt`Burn rate`}
        detail={onViewChange ? <BurnHoursMenu view={view} onViewChange={onViewChange} /> : null}
      >
        {gt`${{ rate: formatRate(burnPerHour, locale) }}%/h`}
      </Figure>
      {onViewChange ? (
        <Figure label={gt`Future usage`}>
          <FutureUsageMenu view={view} onViewChange={onViewChange} />
        </Figure>
      ) : null}
    </dl>
  );
}

function AccountRows({
  pool,
  name,
  now,
}: {
  readonly pool: LimitPool;
  readonly name: string;
  readonly now: number;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const windows = displayLimitWindows(pool);
  const labelFor = (window: LimitPoolWindow) =>
    pool.driver === "cursor"
      ? (cursorUsageWindowDetails(window.id, pool, m)?.label ?? window.label)
      : window.label;
  return (
    <div className="col-span-full flex flex-col gap-2">
      {pool.accounts.map((account, row) => {
        const color = normalizeProviderAccentColor(account.accentColor) ?? barColor(pool.driver);
        return (
          <div key={account.key} className={cn(USAGE_GRID, "items-center gap-y-0")}>
            <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
              {/* A lone account often has its provider's name, which already stands above. */}
              {pool.accounts.length === 1 &&
              (account.displayName === null || account.displayName === name) ? (
                gt`Limits`
              ) : (
                <AccountName account={account} className="min-w-0 truncate" />
              )}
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
                    className="flex flex-col gap-2 px-2 py-2 text-xs tabular-nums"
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
                    <span className="relative h-2.5 rounded-xs" style={{ color }}>
                      <UsageMeter fill={usageLimitDisplayPercent(remaining, showUsed)} track />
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
  controls,
  onViewChange,
}: {
  readonly pool: LimitPool;
  readonly view: UsageLimitsView;
  /** What this provider spent lately, to fill in the time before the first reading. */
  readonly usage: readonly UsageSpan[];
  readonly now: number;
  readonly aside?: ReactNode;
  /** Stand above the chart, where the other tabs keep theirs. */
  readonly controls?: ReactNode;
  readonly onViewChange?: ((view: UsageLimitsView) => void) | undefined;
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
  const left: Record<LimitPoolWindow["kind"], string> = {
    session: gt`left this session`,
    weekly: gt`left this week`,
    monthly: gt`left this month`,
    other: gt`left`,
  };
  const used: Record<LimitPoolWindow["kind"], string> = {
    session: gt`used this session`,
    weekly: gt`used this week`,
    monthly: gt`used this month`,
    other: gt`used`,
  };
  const headline = Math.round(showUsed ? capacity - current : current);
  const count = main.members.length;
  return (
    <section
      aria-label={name}
      className={cn(USAGE_GRID, "gap-y-8 not-first:border-t not-first:pt-8")}
    >
      <div className="flex min-w-0 flex-col gap-4">
        {/* Raised by its line's empty top, as on the other tabs. */}
        <div className="-mt-1 flex flex-col gap-1">
          <p className="text-4xl leading-none font-semibold text-foreground tabular-nums">
            {headline}%
          </p>
          <div className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <h2 className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <ProviderInstanceIcon
                driverKind={pool.driver}
                displayName={name}
                iconClassName="size-4"
              />
              {name}
            </h2>
            <span>
              {count > 1 ? `${gt`of ${{ capacity }}%`} ` : null}
              {showUsed ? used[main.kind] : left[main.kind]}
            </span>
            {aside}
          </div>
        </div>
        <Figures
          forecast={forecast}
          until={until}
          now={now}
          view={view}
          onViewChange={onViewChange}
        />
      </div>
      {/* Moved into the gap so the plot, not its axis labels, starts on the shared line. */}
      <div className="min-w-0 @4xl/usage-page:-ms-14">
        {controls ? <div className="mb-4 @4xl/usage-page:ms-14">{controls}</div> : null}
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
      </div>
      <AccountRows pool={pool} name={name} now={now} />
    </section>
  );
}
