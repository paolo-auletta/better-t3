import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import type { UsageProviderKind } from "@t3tools/contracts/usage";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { useLayoutEffect, useRef, useState } from "react";

import type { DailyTotals, HourlyTotals } from "@t3tools/shared/usageMerge";
import {
  formatDayShort,
  formatHourShort,
  formatTokens,
  formatUsd,
} from "@t3tools/shared/usageFormat";
import { formatRelativeHourShort } from "@t3tools/shared/usageFormatCopy";
import { cn } from "~/lib/utils";
import { PROVIDER_ORDER, PROVIDER_PRESENTATION } from "./usageProviders";
import { UsageDitherPlot } from "./UsageDitherPlot";
import { observeResize } from "~/lib/observeResize";

const VIEW_WIDTH = 960;
const VIEW_HEIGHT = 240;
const TICK_COUNT = 4;
const NONE_LOADING: ReadonlySet<UsageProviderKind> = new Set();

export type UsageChartMetric = "tokens" | "cost";

interface UsageProviderChartProps {
  readonly providers: readonly UsageProviderKind[];
  /** Brings one provider's area to the front and dims the others. */
  readonly highlighted?: UsageProviderKind | null;
  readonly loadingProviders?: ReadonlySet<UsageProviderKind>;
  readonly days: readonly string[];
  readonly daily: readonly DailyTotals[];
  readonly hours: readonly string[];
  readonly hourly: readonly HourlyTotals[];
  readonly metric: UsageChartMetric;
  readonly referenceTime: string | undefined;
  readonly resolution: "day" | "hour";
  readonly timeZone: string;
  readonly hour12: boolean;
}

export interface DayColumn {
  readonly bands: readonly {
    readonly provider: UsageProviderKind;
    readonly value: number;
  }[];
  readonly total: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

function valueFor(
  totals: DailyTotals | HourlyTotals | undefined,
  provider: UsageProviderKind,
  metric: UsageChartMetric,
): number {
  const entry = totals?.byProvider.get(provider);
  if (entry === undefined) return 0;
  return metric === "tokens" ? entry.totalTokens : entry.costUsd;
}

function buildPeriodColumns(
  periods: readonly string[],
  byPeriod: ReadonlyMap<string, DailyTotals | HourlyTotals>,
  metric: UsageChartMetric,
): readonly DayColumn[] {
  return periods.map((period) => {
    const entry = byPeriod.get(period);
    const bands = PROVIDER_ORDER.map((provider) => ({
      provider,
      value: valueFor(entry, provider, metric),
    }));
    return { bands, total: bands.reduce((sum, band) => sum + band.value, 0) };
  });
}

function monotoneTangents(points: readonly Point[]): readonly number[] {
  const count = points.length;
  if (count < 2) return [0];

  const slopes: number[] = [];
  for (let index = 0; index < count - 1; index += 1) {
    const dx = (points[index + 1]?.x ?? 0) - (points[index]?.x ?? 0);
    const dy = (points[index + 1]?.y ?? 0) - (points[index]?.y ?? 0);
    slopes.push(dx === 0 ? 0 : dy / dx);
  }

  const tangents: number[] = Array.from({ length: count }, () => 0);
  tangents[0] = slopes[0] ?? 0;
  tangents[count - 1] = slopes[count - 2] ?? 0;
  for (let index = 1; index < count - 1; index += 1) {
    const previous = slopes[index - 1] ?? 0;
    const next = slopes[index] ?? 0;
    tangents[index] = previous * next <= 0 ? 0 : (previous + next) / 2;
  }

  for (let index = 0; index < count - 1; index += 1) {
    const slope = slopes[index] ?? 0;
    if (slope === 0) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      continue;
    }
    const a = (tangents[index] ?? 0) / slope;
    const b = (tangents[index + 1] ?? 0) / slope;
    const magnitude = a * a + b * b;
    if (magnitude > 9) {
      const scale = 3 / Math.sqrt(magnitude);
      tangents[index] = scale * a * slope;
      tangents[index + 1] = scale * b * slope;
    }
  }

  return tangents;
}

interface CurveSegment {
  readonly from: Point;
  readonly c1: Point;
  readonly c2: Point;
  readonly to: Point;
}

function smoothCurve(points: readonly Point[]): readonly CurveSegment[] {
  if (points.length < 2) return [];
  const tangents = monotoneTangents(points);
  const segments: CurveSegment[] = [];

  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];
    if (from === undefined || to === undefined) continue;
    const dx = to.x - from.x;
    segments.push({
      from,
      c1: { x: from.x + dx / 3, y: from.y + ((tangents[index] ?? 0) * dx) / 3 },
      c2: { x: to.x - dx / 3, y: to.y - ((tangents[index + 1] ?? 0) * dx) / 3 },
      to,
    });
  }
  return segments;
}

/** The curve's height at a position. Control points sit at thirds, so x runs evenly along a segment. */
function curveAt(segments: readonly CurveSegment[], x: number): number {
  const position = x * segments.length;
  const index = Math.min(segments.length - 1, Math.floor(position));
  const segment = segments[index];
  if (segment === undefined) return 0;
  const t = position - index;
  const u = 1 - t;
  return (
    u ** 3 * segment.from.y +
    3 * u * u * t * segment.c1.y +
    3 * u * t * t * segment.c2.y +
    t ** 3 * segment.to.y
  );
}

function niceScale(
  peak: number,
  count: number,
  minStep: number,
): { max: number; ticks: readonly number[] } {
  if (peak <= 0) return { max: 0, ticks: [0] };

  // One step more than asked for beats a coarser step: a peak of 205 ends at 250, not at 300.
  const rawStep = Math.max(peak / (count + 1), minStep);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step =
    [1, 2, 2.5, 5, 10]
      .map((nice) => nice * magnitude)
      .find(
        (nice) =>
          nice >= rawStep * (1 - 1e-9) &&
          // Finer than the labels can show, 2.5 would repeat or skip one.
          Math.abs(nice / minStep - Math.round(nice / minStep)) < 1e-6,
      ) ?? 10 * magnitude;

  const max = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= max + step * 1e-6; value += step) ticks.push(value);
  return { max, ticks };
}

const PLACEHOLDER_TICKS = Array.from({ length: TICK_COUNT + 1 }, (_, index) => index);

function chartScale(
  columns: readonly DayColumn[],
  loadingProviders: ReadonlySet<UsageProviderKind>,
  minStep: number,
) {
  const peak = columns.reduce((max, column) => Math.max(max, column.total), 0);
  return peak === 0 && loadingProviders.size > 0
    ? { max: TICK_COUNT, ticks: PLACEHOLDER_TICKS, labeled: false }
    : { ...niceScale(peak, TICK_COUNT, minStep), labeled: true };
}

function valueToY(value: number, max: number) {
  return max === 0 ? VIEW_HEIGHT : VIEW_HEIGHT * (1 - value / max);
}

function buildChart(
  periods: readonly string[],
  byPeriod: ReadonlyMap<string, DailyTotals | HourlyTotals>,
  metric: UsageChartMetric,
  providers: readonly UsageProviderKind[],
  loadingProviders: ReadonlySet<UsageProviderKind>,
) {
  const columns = buildPeriodColumns(periods, byPeriod, metric);
  // Labels show whole tokens or whole cents, so finer steps would repeat a label.
  const scale = chartScale(columns, loadingProviders, metric === "tokens" ? 1 : 0.01);
  const stepX = periods.length < 2 ? 0 : VIEW_WIDTH / (periods.length - 1);
  const curve = (values: readonly number[]) => {
    const segments = smoothCurve(
      values.map((value, index) => ({
        x: index * stepX,
        y: valueToY(value, scale.max),
      })),
    );
    return (x: number) =>
      segments.length === 0
        ? (values[0] ?? 0) / scale.max
        : Math.max(0, 1 - curveAt(segments, x) / VIEW_HEIGHT);
  };
  // Smooth cumulative totals so the skyline stays within the scale. Adjacent bands share one edge.
  let running = columns.map(() => 0);
  let below: (x: number) => number = () => 0;
  const paths = providers
    .map((provider) => {
      const slot = PROVIDER_ORDER.indexOf(provider);
      const values = columns.map((column) => column.bands[slot]?.value ?? 0);
      return { provider, values, total: values.reduce((sum, value) => sum + value, 0) };
    })
    .filter((path) => path.total > 0)
    .toSorted((a, b) => b.total - a.total)
    .map(({ provider, values }) => {
      running = running.map((sum, index) => sum + (values[index] ?? 0));
      const edge = curve(running);
      const base = below;
      const top = (x: number) => Math.max(base(x), edge(x));
      below = top;
      return {
        provider,
        values,
        loading: loadingProviders.has(provider),
        base,
        top,
        solo: curve(values),
      };
    });
  return { columns, scale, stepX, paths };
}

function UsageChartTooltip({
  tooltipRef,
  label,
  column,
  providers,
  loadingProviders,
  format,
}: {
  readonly tooltipRef: React.Ref<HTMLDivElement>;
  readonly label: string;
  readonly column: DayColumn | undefined;
  readonly providers: readonly UsageProviderKind[];
  readonly loadingProviders: ReadonlySet<UsageProviderKind>;
  readonly format: (value: number) => string;
}) {
  const partial = providers.some((provider) => loadingProviders.has(provider));
  return (
    <div
      ref={tooltipRef}
      className="surface-glass pointer-events-none absolute z-10 min-w-36 max-w-full rounded-xl border border-border/50 px-2.5 py-2 text-xs shadow-lg"
      style={{
        left: "var(--usage-tooltip-left, 0px)",
        top: "var(--usage-tooltip-top, 0px)",
      }}
    >
      <div className="mb-1 text-muted-foreground">{label}</div>
      {providers.map((provider) => {
        const { label: providerLabel, driverKind } = PROVIDER_PRESENTATION[provider];
        return (
          <div key={provider} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-foreground">
              <ProviderInstanceIcon
                driverKind={driverKind}
                displayName={providerLabel}
                iconClassName="size-3"
              />
              {providerLabel}
            </span>
            <span
              className={cn(
                "tabular-nums",
                loadingProviders.has(provider) ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {format(column?.bands.find((band) => band.provider === provider)?.value ?? 0)}
            </span>
          </div>
        );
      })}
      <div className="mt-1 flex items-center justify-between gap-3 border-t border-border pt-1">
        <span className="text-muted-foreground">
          <T>Total</T>
        </span>
        <span className={cn("tabular-nums", partial ? "text-muted-foreground" : "text-foreground")}>
          {format(column?.total ?? 0)}
        </span>
      </div>
    </div>
  );
}

function UsageChartPlot({
  periods,
  columns,
  paths,
  stepX,
  providers,
  loadingProviders,
  format,
  formatTooltipPeriod,
  plot,
  children,
}: {
  readonly periods: readonly string[];
  readonly columns: readonly DayColumn[];
  readonly paths: readonly { provider: UsageProviderKind; top: (x: number) => number }[];
  readonly stepX: number;
  readonly providers: readonly UsageProviderKind[];
  readonly loadingProviders: ReadonlySet<UsageProviderKind>;
  readonly format: (value: number) => string;
  readonly formatTooltipPeriod: (period: string) => string;
  readonly plot: React.ReactNode;
  /** Grid lines, drawn behind the plot. */
  readonly children: React.ReactNode;
}) {
  // The pointer's x as a fraction of the plot, so a period change re-derives the hovered bucket.
  const [hoverFraction, setHoverFraction] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoverPositionRef = useRef<{ x: number; y: number } | null>(null);
  const hoverIndex =
    hoverFraction === null || periods.length === 0
      ? null
      : Math.min(periods.length - 1, Math.round(hoverFraction * (periods.length - 1)));

  const positionTooltip = () => {
    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    const hoverPosition = hoverPositionRef.current;
    if (plot === null || tooltip === null || hoverPosition === null) return;

    const gap = 12;
    const tooltipWidth = tooltip.offsetWidth;
    const tooltipHeight = tooltip.offsetHeight;
    const plotWidth = plot.clientWidth;
    const plotHeight = plot.clientHeight;
    const preferredLeft =
      hoverPosition.x + gap + tooltipWidth <= plotWidth
        ? hoverPosition.x + gap
        : hoverPosition.x - gap - tooltipWidth;
    const preferredTop =
      hoverPosition.y + gap + tooltipHeight <= plotHeight
        ? hoverPosition.y + gap
        : hoverPosition.y - gap - tooltipHeight;
    const left = Math.min(Math.max(0, preferredLeft), Math.max(0, plotWidth - tooltipWidth));
    const top = Math.min(Math.max(0, preferredTop), Math.max(0, plotHeight - tooltipHeight));
    plot.style.setProperty("--usage-tooltip-left", `${left}px`);
    plot.style.setProperty("--usage-tooltip-top", `${top}px`);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- positions the hover tooltip through plot CSS variables before paint and on ResizeObserver
  useLayoutEffect(() => {
    if (hoverIndex === null) return;
    positionTooltip();

    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    if (plot === null || tooltip === null) return;

    return observeResize([plot, tooltip], positionTooltip);
  }, [hoverIndex, positionTooltip]);

  const handleMove = (event: React.MouseEvent<HTMLDivElement>) => {
    const plot = plotRef.current;
    if (plot === null || periods.length === 0) return;
    const bounds = plot.getBoundingClientRect();
    if (bounds.width === 0) return;
    const localX = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left));
    const localY = Math.min(bounds.height, Math.max(0, event.clientY - bounds.top));
    hoverPositionRef.current = { x: localX, y: localY };
    positionTooltip();
    setHoverFraction(localX / bounds.width);
  };

  const hoveredPeriod = hoverIndex === null ? undefined : periods[hoverIndex];

  return (
    <div
      ref={plotRef}
      className="relative min-w-0 flex-1"
      onMouseMove={handleMove}
      onMouseLeave={() => {
        hoverPositionRef.current = null;
        setHoverFraction(null);
      }}
    >
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden
      >
        {children}
      </svg>
      {plot}
      {hoverIndex === null ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0"
          style={{ left: `${(hoverIndex * stepX * 100) / VIEW_WIDTH}%` }}
        >
          <div className="absolute inset-y-0 w-px -translate-x-1/2 bg-muted-foreground/60" />
          {paths.map(({ provider, top }) => {
            const value =
              columns[hoverIndex]?.bands.find((band) => band.provider === provider)?.value ?? 0;
            return value === 0 ? null : (
              <span
                key={provider}
                className="absolute size-2 -translate-1/2 rounded-full ring-2 ring-background"
                style={{
                  top: `${(1 - top(hoverIndex / Math.max(1, periods.length - 1))) * 100}%`,
                  backgroundColor: PROVIDER_PRESENTATION[provider].color,
                }}
              />
            );
          })}
        </div>
      )}

      {hoverIndex === null || hoveredPeriod === undefined ? null : (
        <UsageChartTooltip
          tooltipRef={tooltipRef}
          label={formatTooltipPeriod(hoveredPeriod)}
          column={columns[hoverIndex]}
          providers={providers}
          loadingProviders={loadingProviders}
          format={format}
        />
      )}
    </div>
  );
}

/** Whole amounts need no cents; "$0.50" keeps them. */
function formatAxisUsd(ticks: readonly number[], locale: string) {
  if (!ticks.every(Number.isInteger)) return (value: number) => formatUsd(value, locale);
  const whole = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  return (value: number) => whole.format(value);
}

/** Evenly spaced periods counted back from the latest one, so today always has its label. */
function axisPeriods(periods: readonly string[]) {
  const last = periods.length - 1;
  const step = periods.length <= 7 ? 1 : Math.ceil(periods.length / 6);
  return periods.flatMap((period, index) => {
    const back = (last - index) / step;
    return Number.isInteger(back)
      ? [{ period, back, at: last === 0 ? 0 : index / last, isLast: last > 0 && index === last }]
      : [];
  });
}

export function UsageProviderChart({
  providers,
  highlighted = null,
  loadingProviders = NONE_LOADING,
  days,
  daily,
  hours,
  hourly,
  metric,
  referenceTime,
  resolution,
  timeZone,
  hour12,
}: UsageProviderChartProps) {
  const gt = useGT();
  const locale = useLocale();
  const m = useMessages();
  const periods = resolution === "hour" ? hours : days;
  const totals: readonly (DailyTotals | HourlyTotals)[] = resolution === "hour" ? hourly : daily;
  const byPeriod = new Map(
    totals.map((entry) => ["hourStart" in entry ? entry.hourStart : entry.day, entry]),
  );
  const { columns, scale, paths, stepX } = buildChart(
    periods,
    byPeriod,
    metric,
    providers,
    loadingProviders,
  );

  const drawn = paths
    .map((path) =>
      path.provider === highlighted ? { ...path, top: path.solo, base: () => 0 } : path,
    )
    .toSorted((a, b) => Number(a.provider === highlighted) - Number(b.provider === highlighted));
  const toY = (value: number) => valueToY(value, scale.max);
  const format = (value: number) =>
    metric === "tokens" ? formatTokens(value, locale) : formatUsd(value, locale);
  const formatTick = metric === "tokens" ? format : formatAxisUsd(scale.ticks, locale);
  const formatPeriod = (period: string) =>
    resolution === "hour"
      ? formatHourShort(period, timeZone, hour12, locale)
      : formatDayShort(period, locale);
  const formatTooltipPeriod = (period: string) =>
    resolution === "hour" && referenceTime !== undefined
      ? formatRelativeHourShort(period, referenceTime, timeZone, hour12, m, locale)
      : formatPeriod(period);

  return (
    <div className="@container/usage-chart flex h-full flex-col gap-1">
      {/* Grows with a longer list beside it, so both end on one line. */}
      <div className="flex max-h-96 min-h-52 flex-1 gap-2">
        <div aria-hidden className="relative w-12 shrink-0">
          {scale.labeled
            ? scale.ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute right-0 -translate-y-1/2 text-2xs text-muted-foreground tabular-nums"
                  style={{ top: `${(toY(tick) / VIEW_HEIGHT) * 100}%` }}
                >
                  {tick === 0 ? "0" : formatTick(tick)}
                </span>
              ))
            : null}
        </div>

        <UsageChartPlot
          periods={periods}
          columns={columns}
          paths={drawn}
          stepX={stepX}
          providers={providers}
          loadingProviders={loadingProviders}
          format={format}
          formatTooltipPeriod={formatTooltipPeriod}
          plot={
            <UsageDitherPlot
              version={JSON.stringify([
                metric,
                periods,
                paths.map((path) => [path.provider, path.loading, path.values]),
                scale.max,
                highlighted,
              ])}
              series={drawn.map(({ provider, loading, top, base }) => ({
                key: provider,
                color: PROVIDER_PRESENTATION[provider].color,
                top,
                base,
                strength:
                  (loading ? 0.4 : 1) *
                  (highlighted === null || highlighted === provider ? 1 : 0.2),
              }))}
            />
          }
        >
          {scale.ticks.map((tick) => {
            const y = toY(tick);
            return (
              <line
                key={tick}
                x1={0}
                x2={VIEW_WIDTH}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeWidth={1}
                className="text-border"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </UsageChartPlot>
      </div>

      <div aria-hidden className="relative ms-14 h-4 text-2xs text-muted-foreground">
        {axisPeriods(periods).map(({ period, back, at, isLast }) => (
          <span
            key={period}
            className={cn(
              "absolute top-0 whitespace-nowrap",
              isLast ? "-translate-x-full" : "-translate-x-1/2",
              back % 2 === 1 && "hidden @xl/usage-chart:block",
            )}
            style={{ left: `${at * 100}%` }}
          >
            {formatPeriod(period)}
          </span>
        ))}
      </div>

      {/* The plot and its axes are hover-only; this carries the same figures for screen readers.
          sr-only sits on a wrapper: Firefox does not clip a table's caption by the table's own box. */}
      <div className="sr-only">
        <table>
          <caption>
            {resolution === "hour"
              ? metric === "tokens"
                ? gt`Hourly processed tokens by provider`
                : gt`Hourly cost by provider`
              : metric === "tokens"
                ? gt`Daily processed tokens by provider`
                : gt`Daily cost by provider`}
          </caption>
          <thead>
            <tr>
              <th scope="col">{resolution === "hour" ? gt`Hour` : gt`Day`}</th>
              {providers.map((provider) => (
                <th key={provider} scope="col">
                  {PROVIDER_PRESENTATION[provider].label}
                </th>
              ))}
              {providers.length > 1 ? (
                <th scope="col">
                  <T>Total</T>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {periods.map((period, index) => {
              const column = columns[index];
              return (
                <tr key={period}>
                  <th scope="row">{formatTooltipPeriod(period)}</th>
                  {providers.map((provider) => (
                    <td key={provider}>
                      {format(column?.bands.find((band) => band.provider === provider)?.value ?? 0)}
                    </td>
                  ))}
                  {providers.length > 1 ? <td>{format(column?.total ?? 0)}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
