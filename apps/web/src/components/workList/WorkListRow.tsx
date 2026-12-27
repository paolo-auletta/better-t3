import type { ComponentProps, ReactNode } from "react";

import { useRelativeTimeState } from "~/hooks/useRelativeTimeState";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { WorkTitle } from "./WorkTitle";

/** Shown once the list has room for more than the title, who and when. */
export const WORK_ROW_WIDE_CLASS = "hidden @4xl/work-list:inline-flex";

function CompactTime({ timestamp }: { timestamp: string }) {
  const relative = useRelativeTimeState(timestamp);
  if (relative.status !== "relative") return null;
  return relative.suffix === null ? relative.label : relative.value;
}

/**
 * One pull request or issue on one line: its state, number and title on the left, then what sets
 * it apart, who and when on the right. A phone gives the title a second line instead.
 */
export function WorkListRow({
  selected,
  onOpen,
  onIntent,
  glyph,
  number,
  title,
  aside,
  trailing,
  updatedAt,
  actions,
  className,
  ...props
}: Omit<ComponentProps<"div">, "title"> & {
  selected: boolean;
  onOpen: () => void;
  /** The pointer or focus rests on the row, or leaves it. */
  onIntent?: (resting: boolean) => void;
  glyph: ReactNode;
  number: ReactNode;
  title: string;
  /** Follows the title, such as labels. */
  aside?: ReactNode;
  trailing?: ReactNode;
  updatedAt: string;
  /** Buttons after the row, which cannot sit inside its own button. */
  actions?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center rounded-md [contain-intrinsic-block-size:36px] [content-visibility:auto]",
        // The browser anchors scrolling on the selected row; a write that moves it to the top
        // would drag the list there with it.
        selected
          ? "bg-accent [overflow-anchor:none] forced-colors:outline-2 forced-colors:outline-solid forced-colors:-outline-offset-2"
          : "hover:bg-accent/60",
        className,
      )}
      {...props}
    >
      <button
        type="button"
        data-work-row
        aria-current={selected ? "true" : undefined}
        onClick={onOpen}
        onPointerEnter={() => onIntent?.(true)}
        onPointerLeave={(event) => {
          if (event.currentTarget !== document.activeElement) onIntent?.(false);
        }}
        onFocus={() => onIntent?.(true)}
        onBlur={(event) => {
          if (!event.currentTarget.matches(":hover")) onIntent?.(false);
        }}
        className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md px-3 py-1.5 text-left text-xs text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring @max-md/work-list:py-2.5"
      >
        <span className="inline-flex shrink-0 @max-md/work-list:self-start @max-md/work-list:pt-0.5">
          {glyph}
        </span>
        <span className="hidden w-13 shrink-0 truncate font-mono tabular-nums @lg/work-list:inline">
          {number}
        </span>
        <span
          className="min-w-0 truncate text-sm text-foreground @max-md/work-list:line-clamp-2 @max-md/work-list:whitespace-normal @max-md/work-list:wrap-anywhere"
          dir={textDirection(title)}
        >
          <WorkTitle title={title} />
        </span>
        {aside}
        <span className="ml-auto flex shrink-0 items-center gap-2.5 pl-2">
          {trailing}
          <span className="min-w-8 text-right tabular-nums">
            <CompactTime timestamp={updatedAt} />
          </span>
        </span>
      </button>
      {actions}
    </div>
  );
}
