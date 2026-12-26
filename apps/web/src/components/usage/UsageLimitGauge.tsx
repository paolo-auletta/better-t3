import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  displayLimitWindows,
  type LimitAccount,
  type LimitPool,
  type LimitPoolWindow,
  paceRemainingPercent,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import { cursorUsageWindowDetails, formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { plural, part, useGT, useMessages } from "gt-react";
import { type ReactNode, useState } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { METER_TIP } from "../chat/UsageMeter";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { barColor, PaceIcon } from "./UsageLimits";
import { AccountName, CreditCount, LimitTrigger } from "./UsageLimitAccount";

const SIZE = 208;
const CENTER = SIZE / 2;
/** The dial opens at the bottom, where each ring's name sits beside its start. */
const START = -135;
const SWEEP = 270;
const THICKNESS = 12;
const RING_STEP = 19;
const OUTER = CENTER - 5;
/** Three rings leave room for the figure in the middle. Any further window is in the list only. */
const MAX_RINGS = 3;
const ROUNDING = 1.5;

const point = (radius: number, degrees: number) => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return `${(CENTER + radius * Math.cos(angle)).toFixed(2)} ${(CENTER + radius * Math.sin(angle)).toFixed(2)}`;
};

function sector(inner: number, outer: number, from: number, to: number) {
  const large = to - from > 180 ? 1 : 0;
  return `M${point(outer, from)}A${outer} ${outer} 0 ${large} 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 ${large} 0 ${point(inner, from)}Z`;
}

/** Bends a meter's fill into an arc: the same body, and the same cells where it ends. */
function arcMask(outer: number, from: number, to: number, dither: boolean) {
  const inner = outer - THICKNESS;
  const perDegree = ((outer - THICKNESS / 2) * Math.PI) / 180;
  const length = (to - from) * perDegree;
  const tipLength = dither ? Math.min(40, length * 0.42) : 0;
  const inset = Math.min(ROUNDING, length / 2 - 0.1) / perDegree;
  const bodyEnd = to - Math.max(0, tipLength - 3) / perDegree;
  const body = sector(
    inner + ROUNDING,
    outer - ROUNDING,
    from + inset,
    Math.max(from + inset + 0.01, bodyEnd - inset),
  );
  const rows = THICKNESS / 2;
  let cells = "";
  if (tipLength > 0) {
    const columns = METER_TIP[0]!.length;
    const cell = tipLength / columns / perDegree;
    const tipStart = to - tipLength / perDegree;
    for (let row = 0; row < rows; row++) {
      const edge = outer - row * 2;
      for (const run of METER_TIP[row]!.matchAll(/1+/g)) {
        const start = tipStart + run.index * cell;
        cells += sector(edge - 2.05, edge, start, start + run[0].length * cell);
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}"><path d="${body}" stroke="#000" stroke-width="${ROUNDING * 2}" stroke-linejoin="round"/><path d="${cells}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function Arc({
  outer,
  from,
  sweep,
  fill,
  pace,
  color,
  dimmed,
}: {
  readonly outer: number;
  readonly from: number;
  readonly sweep: number;
  readonly fill: number;
  readonly pace: number | null;
  readonly color: string;
  readonly dimmed: boolean;
}) {
  const dither = useClientSettings((s) => s.usageDither);
  const filled = (sweep * Math.min(100, Math.max(0, fill))) / 100;
  // Kept off the ends, where half the mark would hang over the gap.
  const mark =
    pace === null ? null : from + Math.min(sweep - 1.5, Math.max(1.5, (sweep * pace) / 100));
  const inner = outer - THICKNESS;
  return (
    <div
      className={cn("absolute inset-0 transition-opacity", dimmed && "opacity-25")}
      style={{ color }}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0">
        <path
          d={sector(inner + ROUNDING, outer - ROUNDING, from + 1, from + sweep - 1)}
          className="fill-current stroke-current opacity-10"
          strokeWidth={ROUNDING * 2}
          strokeLinejoin="round"
        />
      </svg>
      {filled > 0 ? (
        <div
          className="absolute inset-0 forced-colors:bg-[Highlight]!"
          style={{
            background: dither
              ? `conic-gradient(from ${from}deg, color-mix(in srgb, currentColor 50%, transparent), currentColor ${filled}deg)`
              : "currentColor",
            maskImage: arcMask(outer, from, from + filled, dither),
          }}
        />
      ) : null}
      {mark === null ? null : (
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0">
          {[
            [outer - 3, outer + 2.5],
            [inner - 2.5, inner + 3],
          ].map(([low = 0, high = 0]) => (
            <g key={low} strokeLinecap="butt">
              <path
                d={`M${point(low, mark)}L${point(high, mark)}`}
                className="stroke-background"
                strokeWidth={5}
              />
              <path
                d={`M${point(low, mark)}L${point(high, mark)}`}
                className="stroke-foreground"
                strokeWidth={2}
              />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

function Dial({
  pool,
  windows,
  labelFor,
  active,
  now,
}: {
  readonly pool: LimitPool;
  readonly windows: readonly LimitPoolWindow[];
  readonly labelFor: (window: LimitPoolWindow) => string;
  readonly active: ActiveLimit | null;
  readonly now: number;
}) {
  const gt = useGT();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const rings = windows.slice(0, MAX_RINGS);
  const count = pool.accounts.length;
  const gap = count > 1 ? Math.min(5, 60 / count) : 0;
  const sweep = (SWEEP - gap * (count - 1)) / count;
  const shown = windows.find((window) => window.id === active?.windowId) ?? windows[0];
  const member = shown?.members.find((entry) => entry.account.key === active?.accountKey);
  const remaining = member ? remainingPercent(member.window) : (shown?.remainingPercent ?? 0);
  return (
    <div aria-hidden className="relative mx-auto -mb-5 size-52 shrink-0">
      {rings.map((window, ring) =>
        window.columns.map((column, position) => {
          const timeLeft = column.window && paceRemainingPercent(column.window, now);
          return (
            <Arc
              key={`${window.kind}:${window.id}:${column.account.key}`}
              outer={OUTER - ring * RING_STEP}
              from={START + position * (sweep + gap)}
              sweep={sweep}
              fill={
                column.window
                  ? usageLimitDisplayPercent(remainingPercent(column.window), showUsed)
                  : 0
              }
              pace={timeLeft === null ? null : usageLimitDisplayPercent(timeLeft, showUsed)}
              color={
                normalizeProviderAccentColor(column.account.accentColor) ?? barColor(pool.driver)
              }
              dimmed={
                active !== null &&
                (active.windowId !== window.id || active.accountKey !== column.account.key)
              }
            />
          );
        }),
      )}
      {rings.map((window, ring) => {
        const middle = OUTER - ring * RING_STEP - THICKNESS / 2;
        const [left = "0", top = "0"] = point(middle, START).split(" ");
        return (
          <span
            key={`${window.kind}:${window.id}`}
            className={cn(
              "absolute -translate-y-1/2 text-3xs leading-none whitespace-nowrap transition-colors",
              active?.windowId === window.id ? "text-foreground" : "text-muted-foreground",
            )}
            style={{ left: `${Number(left) + 11}px`, top: `${Number(top) + 6}px` }}
          >
            {labelFor(window)}
          </span>
        );
      })}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 pb-2">
        <span className="text-3xl leading-none font-semibold text-foreground tabular-nums">
          {usageLimitDisplayPercent(remaining, showUsed)}%
        </span>
        <span className="text-2xs text-muted-foreground">
          {showUsed
            ? gt`${{ window: shown ? labelFor(shown) : "" }} used`
            : gt`${{ window: shown ? labelFor(shown) : "" }} left`}
        </span>
      </div>
    </div>
  );
}

interface ActiveLimit {
  readonly windowId: string;
  readonly accountKey: string;
}

function LimitFigure({
  account,
  window,
  now,
  onActive,
  wide,
}: {
  readonly account: LimitAccount;
  readonly window: LimitPoolWindow;
  readonly now: number;
  readonly onActive: (active: ActiveLimit | null) => void;
  /** The figure has a whole row, so its reset fits beside it. */
  readonly wide?: string;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const member = window.members.find((entry) => entry.account.key === account.key);
  if (!member) {
    return (
      <span className="px-2 py-1.5 text-end text-xs text-muted-foreground">
        {window.kind === "monthly" && account.limits.zeroSpendCap ? gt`$0 cap` : "-"}
      </span>
    );
  }
  const reset = window.resets.find((entry) => entry.member === member);
  const resetsIn = reset && reset.at > now ? `↻ ${formatDuration(reset.at - now, m)}` : null;
  return (
    <LimitTrigger
      account={account}
      window={member.window}
      reset={reset}
      now={now}
      onActiveChange={(active) =>
        onActive(active ? { windowId: window.id, accountKey: account.key } : null)
      }
      className={cn(
        "px-2 py-1.5 text-xs tabular-nums",
        wide === undefined ? "flex flex-col items-end" : "flex w-full items-baseline gap-3",
      )}
    >
      {wide === undefined ? null : (
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{wide}</span>
      )}
      <span className="text-sm font-medium text-foreground">
        {usageLimitDisplayPercent(remainingPercent(member.window), showUsed)}%
      </span>
      <span
        className={cn(
          "whitespace-nowrap text-muted-foreground",
          wide !== undefined && "w-20 text-end",
        )}
      >
        {resetsIn ?? "-"}
      </span>
    </LimitTrigger>
  );
}

/** A provider's accounts share one dial: a ring per window, split into an arc per account. */
export function UsageLimitGauge({
  pool,
  now,
  aside,
}: {
  readonly pool: LimitPool;
  readonly now: number;
  readonly aside?: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const [active, setActive] = useState<ActiveLimit | null>(null);
  const windows = displayLimitWindows(pool);
  const label = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  const labelFor = (window: LimitPoolWindow) =>
    (pool.driver === "cursor" ? cursorUsageWindowDetails(window.id, pool, m)?.label : null) ??
    window.label;
  const several = pool.accounts.length > 1;
  const pace = windows[0]?.pace;
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border/70 p-4">
      <div className="flex min-h-5 items-center gap-2">
        <ProviderInstanceIcon
          driverKind={pool.driver}
          displayName={label}
          indicatorBackground="var(--background)"
          className="size-4"
          iconClassName="size-4 text-foreground/80"
        />
        <h2 className="truncate text-sm font-medium text-foreground">{label}</h2>
        {aside}
        <span className="ms-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {several
            ? gt`${plural(
                { count: pool.accounts.length },
                {
                  one: part`${{ count: pool.accounts.length }} account`,
                  other: part`${{ count: pool.accounts.length }} accounts`,
                },
              )}`
            : null}
          {pace ? <PaceIcon pace={pace} /> : null}
        </span>
      </div>
      <Dial pool={pool} windows={windows} labelFor={labelFor} active={active} now={now} />
      {several ? (
        <div
          className="-mx-2 grid items-center"
          style={{
            gridTemplateColumns: `minmax(0,1fr) repeat(${windows.length}, minmax(4.5rem, auto))`,
          }}
        >
          <span />
          {windows.map((window) => (
            <span
              key={`${window.kind}:${window.id}`}
              className="truncate px-2 pb-1 text-end text-2xs text-muted-foreground"
            >
              {labelFor(window)}
            </span>
          ))}
          {pool.accounts.map((account) => (
            <div
              key={account.key}
              className="col-span-full grid grid-cols-subgrid items-center border-t border-border/50 py-0.5"
            >
              <span className="flex min-w-0 items-center gap-1.5 px-2 text-xs text-foreground">
                <AccountName account={account} className="truncate" />
                <CreditCount account={account} />
              </span>
              {windows.map((window) => (
                <LimitFigure
                  key={`${window.kind}:${window.id}`}
                  account={account}
                  window={window}
                  now={now}
                  onActive={setActive}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="-mx-2 flex flex-col">
          {windows.map((window) => (
            <div
              key={`${window.kind}:${window.id}`}
              className="flex flex-col border-t border-border/50 py-0.5"
            >
              <LimitFigure
                account={pool.accounts[0]!}
                window={window}
                now={now}
                onActive={setActive}
                wide={labelFor(window)}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
