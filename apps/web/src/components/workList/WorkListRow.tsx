import type { ComponentProps, ReactNode } from "react";

import { useRelativeTimeState } from "~/hooks/useRelativeTimeState";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { ProjectFilterIcon } from "../pullRequest/PullRequestListFilters";
import { WorkTitle } from "./WorkTitle";

function CompactTime({ timestamp }: { timestamp: string }) {
  const relative = useRelativeTimeState(timestamp);
  if (relative.status !== "relative") return null;
  return relative.suffix === null ? relative.label : relative.value;
}

/** A row of either list, laid out as the sidebar lays out a thread: title and time over its project. */
export function WorkListRow({
  selected,
  onOpen,
  onIntent,
  title,
  project,
  place,
  aside,
  updatedAt,
  actions,
  className,
  ...props
}: Omit<ComponentProps<"div">, "title"> & {
  selected: boolean;
  onOpen: () => void;
  /** The pointer or focus rests on the row, or leaves it. */
  onIntent?: (resting: boolean) => void;
  title: string;
  project: ComponentProps<typeof ProjectFilterIcon>["project"] | undefined;
  /** The repository and number, or the tracker's key. */
  place: ReactNode;
  /** Only what sets the row apart from its group, and who has it. */
  aside?: ReactNode;
  updatedAt: string;
  /** Buttons after the row, which cannot sit inside its own button. */
  actions?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center rounded-md @max-md/work-list:-mx-3 [contain-intrinsic-block-size:60px] [content-visibility:auto]",
        // The browser anchors scrolling on the selected row; a write that moves it to the top
        // would drag the list there with it.
        selected
          ? "bg-accent/60 [overflow-anchor:none] forced-colors:outline-2 forced-colors:outline-solid forced-colors:-outline-offset-2"
          : "hover:bg-accent/35",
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
        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 rounded-md px-3 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex w-full min-w-0 items-baseline gap-4">
          <span
            className="min-w-0 flex-1 truncate text-sm text-foreground @max-md/work-list:line-clamp-2 @max-md/work-list:whitespace-normal @max-md/work-list:wrap-anywhere"
            dir={textDirection(title)}
          >
            <WorkTitle title={title} />
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            <CompactTime timestamp={updatedAt} />
          </span>
        </span>
        <span className="flex h-5 w-full min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {project ? <ProjectFilterIcon project={project} /> : null}
          <span dir="ltr" className="min-w-0 flex-1 truncate tabular-nums">
            {place}
          </span>
          {aside ? <span className="flex shrink-0 items-center gap-2.5">{aside}</span> : null}
        </span>
      </button>
      {actions}
    </div>
  );
}
