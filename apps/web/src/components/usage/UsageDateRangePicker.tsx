import { UsageDay, type UsageSummaryInput } from "@t3tools/contracts";
import { formatDayShort, makeWindow } from "@t3tools/shared/usageFormat";
import { CalendarDaysIcon, CheckIcon, ChevronDownIcon } from "lucide-react";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { useState } from "react";
import type { DateRange } from "@daypicker/react";

import { cn } from "../../lib/utils";
import { weekStartsOn } from "../../timestampFormat";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Kbd } from "../ui/kbd";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { WINDOW_OPTIONS } from "./usageShortcuts";

/** A custom window of whole days, both ends included, as YYYY-MM-DD in the local zone. */
export interface UsageDayRange {
  readonly sinceDay: string;
  readonly untilDay: string;
}

/** Longest custom range, so the daily chart and breakdown stay readable. */
const MAX_RANGE_DAYS = 366;

function dayString(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseDay(day: string) {
  const [year = 1970, month = 1, dayOfMonth = 1] = day
    .split("-")
    .map((part) => Number.parseInt(part, 10));
  return new Date(year, month - 1, dayOfMonth);
}

function daysBetween(since: Date, until: Date) {
  return Math.round((until.getTime() - since.getTime()) / 86_400_000) + 1;
}

/**
 * The usage window for a custom range. A single day reads hour by hour, like Past 24h; longer
 * ranges read day by day.
 */
export function makeRangeWindow(range: UsageDayRange, now = new Date()): UsageSummaryInput {
  const { timeZone } = makeWindow(1, now);
  const sinceDay = UsageDay.make(range.sinceDay);
  const untilDay = UsageDay.make(range.untilDay);
  if (range.sinceDay !== range.untilDay) return { sinceDay, untilDay, timeZone, resolution: "day" };
  const start = parseDay(range.sinceDay);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  const untilMs = Math.min(end.getTime(), Math.floor(now.getTime() / 60_000) * 60_000);
  return {
    sinceDay,
    untilDay,
    timeZone,
    resolution: "hour",
    sinceTime: start.toISOString(),
    untilTime: new Date(untilMs).toISOString(),
  };
}

export function UsageDateRangePicker({
  presetDays,
  window,
  shortcutLabel,
  onSelectPreset,
  onSelectRange,
}: {
  /** The preset in use, or null for a custom range. */
  readonly presetDays: number | null;
  readonly window: UsageSummaryInput;
  readonly shortcutLabel: (option: (typeof WINDOW_OPTIONS)[number]) => string | null;
  readonly onSelectPreset: (days: number) => void;
  readonly onSelectRange: (range: UsageDayRange) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(undefined);
  // Read when the picker opens, so a page left open past midnight still offers today.
  const [today, setToday] = useState(() => new Date());
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const preset = WINDOW_OPTIONS.find((option) => option.days === presetDays);
  const rangeLabel =
    window.sinceDay === window.untilDay
      ? formatDayShort(window.sinceDay, locale)
      : gt`${{ start: formatDayShort(window.sinceDay, locale) }} – ${{ end: formatDayShort(window.untilDay, locale) }}`;

  const draftDays =
    draft?.from && draft.to ? daysBetween(draft.from, draft.to) : draft?.from ? 1 : 0;
  const draftTooLong = draftDays > MAX_RANGE_DAYS;
  const draftLabel = !draft?.from
    ? gt`Pick a start day, then an end day`
    : !draft.to || dayString(draft.from) === dayString(draft.to)
      ? formatDayShort(dayString(draft.from), locale)
      : gt`${{ start: formatDayShort(dayString(draft.from), locale) }} – ${{ end: formatDayShort(dayString(draft.to), locale) }} · ${{ days: draftDays }} days`;

  const openPicker = (nextOpen: boolean) => {
    // Start from the range on screen, so the calendar shows what the page shows.
    if (nextOpen) {
      setToday(new Date());
      setDraft({ from: parseDay(window.sinceDay), to: parseDay(window.untilDay) });
    }
    setOpen(nextOpen);
  };
  const apply = () => {
    if (!draft?.from || draftTooLong) return;
    const to = draft.to ?? draft.from;
    onSelectRange({ sinceDay: dayString(draft.from), untilDay: dayString(to) });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={openPicker}>
      <PopoverTrigger
        render={<Button variant="outline" />}
        aria-label={gt`Usage period: ${{ period: preset ? m(preset.label) : rangeLabel }}`}
        className="min-w-0"
      >
        <CalendarDaysIcon aria-hidden className="size-4" />
        <span className="truncate">{preset ? m(preset.label) : rangeLabel}</span>
        {preset ? (
          <span className="hidden truncate text-muted-foreground @2xl/usage-page:inline">
            {rangeLabel}
          </span>
        ) : null}
        <ChevronDownIcon aria-hidden className="size-3 shrink-0 text-muted-foreground/70" />
      </PopoverTrigger>
      <PopoverPopup align="end" padding="none" aria-label={gt`Choose usage period`}>
        <div className="flex flex-col sm:flex-row">
          <div
            role="group"
            aria-label={gt`Presets`}
            className="flex shrink-0 flex-col gap-0.5 border-b p-1.5 sm:w-44 sm:border-e sm:border-b-0"
          >
            {WINDOW_OPTIONS.map((option) => {
              const selected = option.days === presetDays;
              const shortcut = shortcutLabel(option);
              return (
                <button
                  key={option.days}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    onSelectPreset(option.days);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <CheckIcon
                    aria-hidden
                    className={cn("size-3.5 shrink-0", selected ? "opacity-100" : "opacity-0")}
                  />
                  <span className="min-w-0 flex-1 truncate">{m(option.label)}</span>
                  {shortcut ? <Kbd className="shrink-0">{shortcut}</Kbd> : null}
                </button>
              );
            })}
            <div
              aria-current={presetDays === null ? "true" : undefined}
              className={cn(
                "mt-auto hidden h-8 items-center gap-2 rounded-md px-2 text-sm sm:flex",
                presetDays === null ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <CheckIcon
                aria-hidden
                className={cn("size-3.5", presetDays === null ? "opacity-100" : "opacity-0")}
              />
              <T>Custom range</T>
            </div>
          </div>
          <div className="flex flex-col gap-3 p-3">
            <Calendar
              mode="range"
              numberOfMonths={2}
              showOutsideDays={false}
              selected={draft}
              // A click after a complete range starts a new one, instead of stretching the old.
              onSelect={(next, clicked) =>
                setDraft(draft?.from && draft.to ? { from: clicked, to: undefined } : next)
              }
              defaultMonth={
                draft?.to
                  ? new Date(draft.to.getFullYear(), draft.to.getMonth() - 1, 1)
                  : new Date(today.getFullYear(), today.getMonth() - 1, 1)
              }
              endMonth={todayStart}
              disabled={{ after: todayStart }}
              {...(weekStartsOn === undefined ? {} : { weekStartsOn })}
            />
            <div className="flex items-center justify-between gap-3 border-t pt-3">
              <span
                className={cn(
                  "min-w-0 truncate text-xs tabular-nums",
                  draftTooLong ? "text-destructive-foreground" : "text-muted-foreground",
                )}
              >
                {draftTooLong ? gt`Pick at most ${{ days: MAX_RANGE_DAYS }} days` : draftLabel}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                  <T>Cancel</T>
                </Button>
                <Button size="sm" disabled={!draft?.from || draftTooLong} onClick={apply}>
                  <T>Apply</T>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
