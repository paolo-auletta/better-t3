import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { UsageDay, type UsageSummaryInput } from "@t3tools/contracts/usage";
import { formatDayShort, makeWindow } from "@t3tools/shared/usageFormat";
import { CalendarDaysIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";
import type { DateRange } from "@daypicker/react";

import { cn } from "../../lib/utils";
import { weekStartsOn } from "../../timestampFormat";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { MenuShortcut } from "../ui/menu";
import { resolveShortcutCommand } from "../../keybindings";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { WINDOW_OPTIONS, windowOptionForDigit } from "./usageShortcuts";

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
  keybindings,
  onSelectPreset,
  onSelectRange,
}: {
  /** The preset in use, or null for a custom range. */
  readonly presetDays: number | null;
  readonly window: UsageSummaryInput;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly onSelectPreset: (days: number) => void;
  readonly onSelectRange: (range: UsageDayRange) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const narrow = useMediaQuery("max-sm");
  const [open, setOpen] = useState(false);
  // The calendar shows only once Custom range is chosen; until then the picker is a short list.
  const [custom, setCustom] = useState(false);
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
  const months = narrow ? 1 : 2;
  const lastDay = draft?.to ?? draft?.from ?? today;

  const openPicker = (nextOpen: boolean) => {
    // Start from the range on screen, so the calendar shows what the page shows.
    if (nextOpen) {
      setToday(new Date());
      setCustom(presetDays === null);
      setDraft({ from: parseDay(window.sinceDay), to: parseDay(window.untilDay) });
    }
    setOpen(nextOpen);
  };
  const choosePreset = (days: number) => {
    onSelectPreset(days);
    setOpen(false);
  };
  const apply = () => {
    if (!draft?.from || draftTooLong) return;
    const to = draft.to ?? draft.from;
    onSelectRange({ sinceDay: dayString(draft.from), untilDay: dayString(to) });
    setOpen(false);
  };

  const presets = (
    <div role="group" aria-label={gt`Presets`} className="flex flex-col gap-0.5">
      {WINDOW_OPTIONS.map((option) => (
        <PresetRow
          key={option.days}
          selected={!custom && option.days === presetDays}
          onClick={() => choosePreset(option.days)}
          shortcut={option.digit}
        >
          {m(option.label)}
        </PresetRow>
      ))}
      <div aria-hidden className="mx-2 my-1 h-px bg-border" />
      <PresetRow
        selected={custom || presetDays === null}
        onClick={() => setCustom(true)}
        trailing={custom ? null : <ChevronRightIcon aria-hidden className="size-4 opacity-60" />}
      >
        <T>Custom range</T>
      </PresetRow>
    </div>
  );

  return (
    <Popover open={open} onOpenChange={openPicker}>
      <PopoverTrigger
        render={<Button variant="outline" />}
        aria-label={gt`Usage period: ${{ period: preset ? m(preset.label) : rangeLabel }}`}
        // On a narrow page the period takes the row's spare width, so the row matches the one above.
        className="min-w-0 flex-1 justify-start @xl/usage-page:flex-none"
      >
        <CalendarDaysIcon aria-hidden className="size-4" />
        <span className="truncate">{preset ? m(preset.label) : rangeLabel}</span>
        {preset ? (
          <span className="hidden truncate text-muted-foreground @5xl/usage-page:inline">
            {rangeLabel}
          </span>
        ) : null}
        <ChevronDownIcon aria-hidden className="ms-auto size-3 shrink-0 text-muted-foreground/70" />
      </PopoverTrigger>
      <PopoverPopup
        // The popover keeps the size it measured on opening, so the calendar view gets a fresh one.
        key={custom ? "custom" : "presets"}
        align="end"
        padding="none"
        aria-label={gt`Choose usage period`}
        // The page's period shortcuts keep working while the picker has focus.
        onKeyDown={(event) => {
          const command = resolveShortcutCommand(event.nativeEvent, keybindings, {
            context: { usagePageOpen: true },
          });
          const option =
            WINDOW_OPTIONS.find((entry) => entry.command === command) ??
            windowOptionForDigit(event);
          if (!option) return;
          event.preventDefault();
          event.stopPropagation();
          choosePreset(option.days);
        }}
      >
        {!custom ? (
          <div className="w-60 p-1.5">{presets}</div>
        ) : (
          <div className="flex">
            {narrow ? null : <div className="w-48 shrink-0 border-e p-1.5">{presets}</div>}
            <div className="flex min-w-0 flex-col">
              {narrow ? (
                <div className="flex items-center gap-1 border-b p-1.5">
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={gt`Back to presets`}
                    onClick={() => setCustom(false)}
                  >
                    <ChevronLeftIcon aria-hidden />
                  </Button>
                  <span className="text-sm font-medium">
                    <T>Custom range</T>
                  </span>
                </div>
              ) : null}
              <div className="px-3 pt-3 pb-2">
                <Calendar
                  mode="range"
                  numberOfMonths={months}
                  showOutsideDays={false}
                  className="sm:[--cell-size:--spacing(8)]"
                  selected={draft}
                  // A click after a complete range starts a new one, instead of stretching the old.
                  onSelect={(next, clicked) =>
                    setDraft(draft?.from && draft.to ? { from: clicked, to: undefined } : next)
                  }
                  defaultMonth={
                    new Date(lastDay.getFullYear(), lastDay.getMonth() - (months - 1), 1)
                  }
                  endMonth={todayStart}
                  disabled={{ after: todayStart }}
                  // Days still to come are left blank rather than struck through.
                  hidden={{ after: todayStart }}
                  {...(weekStartsOn === undefined ? {} : { weekStartsOn })}
                />
              </div>
              <div className="flex items-center justify-between gap-4 border-t px-3 py-2.5">
                <span
                  className={cn(
                    "min-w-0 truncate text-xs tabular-nums",
                    draftTooLong ? "text-destructive-foreground" : "text-muted-foreground",
                  )}
                >
                  {draftTooLong ? gt`Pick at most ${{ days: MAX_RANGE_DAYS }} days` : draftLabel}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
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
        )}
      </PopoverPopup>
    </Popover>
  );
}

function PresetRow({
  selected,
  shortcut,
  trailing,
  onClick,
  children,
}: {
  readonly selected: boolean;
  readonly shortcut?: string | null;
  readonly trailing?: ReactNode;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center gap-3 rounded-md px-2.5 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        selected
          ? "bg-accent text-foreground"
          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut ? <MenuShortcut>{shortcut}</MenuShortcut> : null}
      {trailing}
    </button>
  );
}
