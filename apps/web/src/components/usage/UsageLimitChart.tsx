import { type LimitForecast, type LimitPoint, limitValueAt } from "@t3tools/shared/limitForecast";
import type { LimitAccount } from "@t3tools/shared/usageLimits";
import { T, useGT, useLocale } from "gt-react";
import { useId, useState } from "react";

import { usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { formatShortTimestamp } from "../../timestampFormat";
import { AccountName } from "./UsageLimitAccount";
import type { UsageLimitsView } from "./usagePagePreferences";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The drawing's own units. It stretches to its box, and strokes keep their width. */
const SIZE = 1000;

/** Rates round to what the figure can carry: 12, 2.4, 0.35. */
export function formatRate(rate: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumSignificantDigits: 2 }).format(rate);
}

/** "Mon 10:59 PM", with the date once a weekday alone could mean two days. */
export function useMomentFormat(now: number) {
  const locale = useLocale();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  return (at: number, dayOnly = false) => {
    const far = Math.abs(at - now) > 6.5 * DAY;
    const day = new Intl.DateTimeFormat(
      locale,
      far ? { month: "short", day: "numeric" } : { weekday: "short" },
    ).format(at);
    return dayOnly
      ? day
      : `${day} ${formatShortTimestamp(new Date(at).toISOString(), timestampFormat)}`;
  };
}

function slice(points: readonly LimitPoint[], from: number, to: number): readonly LimitPoint[] {
  if (to <= from) return [];
  const edge = (at: number, side: "before" | "after") => {
    const value = limitValueAt(points, at, side);
    return value === null ? [] : [{ at, value }];
  };
  return [
    ...edge(from, "after"),
    ...points.filter(({ at }) => at > from && at < to),
    ...edge(to, "before"),
  ];
}

interface Tick {
  readonly at: number;
  /** Where its label stands: under the line, or in the middle of the day it opens. */
  readonly labelAt: number;
  readonly label: string;
}

function timeTicks(since: number, until: number, locale: string): readonly Tick[] {
  const days = (until - since) / DAY;
  const ticks: Tick[] = [];
  const at = new Date(since);
  if (days > 3) {
    const step = Math.ceil(days / 12);
    const format = new Intl.DateTimeFormat(
      locale,
      days > 14 ? { month: "short", day: "numeric" } : { weekday: "short", day: "numeric" },
    );
    for (at.setHours(0, 0, 0, 0); at.getTime() < until; at.setDate(at.getDate() + step)) {
      const middle = at.getTime() + (step * DAY) / 2;
      ticks.push({
        at: at.getTime(),
        labelAt: days > 14 ? at.getTime() : middle,
        label: format.format(at),
      });
    }
    return ticks;
  }
  const format = new Intl.DateTimeFormat(locale, { hour: "numeric" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  at.setMinutes(0, 0, 0);
  at.setHours(Math.floor(at.getHours() / 3) * 3);
  for (; at.getTime() < until; at.setHours(at.getHours() + 3)) {
    ticks.push({
      at: at.getTime(),
      labelAt: at.getTime(),
      label: at.getHours() === 0 ? weekday.format(at) : format.format(at),
    });
  }
  return ticks;
}

function ceilingFor(peak: number) {
  const step = 10 ** Math.floor(Math.log10(Math.max(peak, 1e-3)));
  return [1, 2, 4, 5, 10].map((nice) => nice * step).find((nice) => nice >= peak) ?? peak;
}

export function UsageLimitChart({
  forecast,
  accounts,
  chart,
  showUsed,
  color,
  now,
  since,
  until,
}: {
  readonly forecast: LimitForecast;
  readonly accounts: readonly LimitAccount[];
  readonly chart: UsageLimitsView["chart"];
  readonly showUsed: boolean;
  readonly color: string;
  readonly now: number;
  readonly since: number;
  readonly until: number;
}) {
  const gt = useGT();
  const locale = useLocale();
  const gradient = useId();
  const formatMoment = useMomentFormat(now);
  const [hovered, setHovered] = useState<number | null>(null);
  const isRate = chart === "rate";
  const past = isRate ? forecast.historyRate : forecast.history;
  const future = isRate ? forecast.projectedRate : forecast.projected;
  const max = isRate
    ? ceilingFor(Math.max(...[...past, ...future].map(({ value }) => value), 0.1))
    : forecast.capacity;
  const shown = (value: number) => (!isRate && showUsed ? forecast.capacity - value : value);
  const x = (at: number) => (at - since) / (until - since);
  const y = (value: number) => 1 - shown(value) / max;
  const format = (value: number) =>
    isRate ? gt`${{ rate: formatRate(value, locale) }}%/h` : `${Math.round(value)}%`;

  const line = (points: readonly LimitPoint[]) =>
    points
      .map(
        ({ at, value }, index) =>
          `${index === 0 ? "M" : "L"}${(x(at) * SIZE).toFixed(2)} ${(y(value) * SIZE).toFixed(2)}`,
      )
      .join("");
  const area = (points: readonly LimitPoint[]) =>
    points.length < 2
      ? ""
      : `${line(points)}L${x(points.at(-1)!.at) * SIZE} ${SIZE}L${x(points[0]!.at) * SIZE} ${SIZE}Z`;

  const measuredFrom = Math.max(since, forecast.measuredFrom);
  const estimated = slice(past, since, Math.min(now, measuredFrom));
  const measured = slice(past, measuredFrom, now);
  const ahead = slice(future, now, until);
  const ticks = timeTicks(since, until, locale);
  const emptyAt =
    !isRate && forecast.emptyAt !== null && forecast.emptyAt < until ? forecast.emptyAt : null;
  const emptyLabel =
    emptyAt === null
      ? null
      : emptyAt <= now
        ? gt`Empty now`
        : gt`Empty ${{ moment: formatMoment(emptyAt) }}`;
  const hoveredAt = hovered === null ? null : since + hovered * (until - since);
  const hoveredValue =
    hoveredAt === null ? null : limitValueAt(hoveredAt < now ? past : future, hoveredAt);
  const nowValue = isRate ? forecast.burnPerHour : forecast.current;
  const place = (at: number, value: number) => ({
    left: `${x(at) * 100}%`,
    top: `${y(value) * 100}%`,
  });

  return (
    <div className="flex flex-col gap-2 text-xs text-muted-foreground tabular-nums">
      <div className="flex gap-3 pt-6">
        <div aria-hidden className="relative h-52 w-10 shrink-0 @2xl/usage-page:h-60">
          {[1, 0.5, 0].map((share) => (
            <span
              key={share}
              className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
              style={{ top: `${(1 - share) * 100}%` }}
            >
              {format(share * max)}
            </span>
          ))}
        </div>
        <div
          className="relative min-w-0 flex-1"
          onPointerMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            setHovered(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)));
          }}
          onPointerLeave={() => setHovered(null)}
        >
          <svg
            aria-hidden
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible [&_path]:[vector-effect:non-scaling-stroke]"
            style={{ color }}
          >
            <defs>
              <linearGradient
                id={gradient}
                x1="0"
                y1="0"
                x2="0"
                y2={SIZE}
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0" stopColor="currentColor" stopOpacity="0.36" />
                <stop offset="0.95" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g className="stroke-border" fill="none">
              {[0, 0.5, 1].map((share) => (
                <path key={share} d={`M0 ${share * SIZE}H${SIZE}`} />
              ))}
              {ticks
                .filter(({ at }) => at > since)
                .map(({ at }) => (
                  <path key={at} d={`M${x(at) * SIZE} 0V${SIZE}`} opacity="0.5" />
                ))}
            </g>
            <g fill={`url(#${gradient})`}>
              <path d={area(estimated)} opacity="0.6" />
              <path d={area(measured)} />
              <path d={area(ahead)} opacity="0.35" />
            </g>
            <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d={line(estimated)} opacity="0.55" />
              <path d={line(measured)} />
              <path d={line(ahead)} strokeDasharray="6 5" />
            </g>
          </svg>
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div
              className="absolute -top-1.5 -bottom-1.5 w-px -translate-x-1/2 bg-foreground/45"
              style={{ left: `${x(now) * 100}%` }}
            >
              <span className="absolute bottom-full left-1/2 -translate-x-1/2 pb-0.5">
                {gt`Now`}
              </span>
            </div>
            <span
              className="absolute size-3 -translate-1/2 rounded-full border-2 border-card"
              style={{ ...place(now, nowValue), backgroundColor: color }}
            />
            {emptyAt === null ? null : (
              <span className="absolute" style={place(emptyAt, 0)}>
                <span className="absolute size-3 -translate-1/2 rounded-full border-2 border-foreground bg-card" />
                <span
                  className={cn(
                    "absolute rounded-md bg-card/85 px-1 whitespace-nowrap text-foreground",
                    showUsed ? "top-3" : "bottom-3",
                    x(emptyAt) > 0.85
                      ? "right-0"
                      : x(emptyAt) - x(now) < 0.12
                        ? "left-0"
                        : "-translate-x-1/2",
                  )}
                >
                  {emptyLabel}
                </span>
              </span>
            )}
            {hoveredAt === null || hoveredValue === null ? null : (
              <>
                <span
                  className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground/25"
                  style={{ left: `${hovered! * 100}%` }}
                />
                <span
                  className="absolute size-2 -translate-1/2 rounded-full"
                  style={{ ...place(hoveredAt, hoveredValue), backgroundColor: color }}
                />
              </>
            )}
          </div>
          {hoveredAt === null || hoveredValue === null ? null : (
            <div
              className={cn(
                "pointer-events-none absolute top-2 z-10 min-w-44 rounded-xl border border-border/50 bg-popover px-2.5 py-2 shadow-lg",
                hovered! > 0.6 ? "-translate-x-[calc(100%+12px)]" : "translate-x-3",
              )}
              style={{ left: `${hovered! * 100}%` }}
            >
              <div className="mb-1 flex justify-between gap-4">
                <span>{formatMoment(hoveredAt)}</span>
                <span>
                  {hoveredAt > now ? gt`Forecast` : hoveredAt < measuredFrom ? gt`Estimate` : null}
                </span>
              </div>
              {!isRate && accounts.length > 1
                ? accounts.map((account) => (
                    <div key={account.key} className="flex justify-between gap-4 text-foreground">
                      <AccountName account={account} className="min-w-0 truncate" />
                      <span>
                        {Math.round(
                          ((value) => (showUsed ? 100 - value : value))(
                            limitValueAt(forecast.accounts.get(account.key) ?? [], hoveredAt) ?? 0,
                          ),
                        )}
                        %
                      </span>
                    </div>
                  ))
                : null}
              <div
                className={cn(
                  "flex justify-between gap-4 text-foreground",
                  !isRate && accounts.length > 1 && "mt-1 border-t border-border pt-1",
                )}
              >
                <span className="text-muted-foreground">
                  {isRate ? gt`Drain rate` : showUsed ? <T>Used</T> : <T>Left</T>}
                </span>
                <span>{format(shown(hoveredValue))}</span>
              </div>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden className="relative ms-13 h-4">
        {ticks.map(({ at, labelAt, label }, index) =>
          x(labelAt) < 0.02 || x(labelAt) > 0.98 ? null : (
            <span
              key={at}
              className={cn(
                "absolute -translate-x-1/2 whitespace-nowrap",
                index % 2 === 1 && "hidden @2xl/usage-page:block",
              )}
              style={{ left: `${x(labelAt) * 100}%` }}
            >
              {label}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
