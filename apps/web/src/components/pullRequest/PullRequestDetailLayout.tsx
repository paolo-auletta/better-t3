import { useGT } from "gt-react";
import { LockIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { Badge } from "../ui/badge";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { WORK_COLUMN_CLASS, WorkByline } from "../workList/WorkPage";

export function PullRequestPrivateMark({ className }: { className?: string }) {
  const gt = useGT();
  const label = gt`Private`;
  return (
    <SharedTooltipTrigger
      render={<LockIcon role="img" aria-label={label} className={cn("shrink-0", className)} />}
      label={label}
    />
  );
}

export function PullRequestPrivateBadge() {
  const gt = useGT();
  return (
    <Badge size="control" variant="outline">
      <span className="flex items-center gap-1 text-muted-foreground">
        <LockIcon className="size-3.5" />
        {gt`Private`}
      </span>
    </Badge>
  );
}

export function PullRequestDetailHeaderBody({
  back,
  title,
  author,
  source,
  updated,
  files,
  diffStat,
}: {
  back?: ReactNode;
  title: ReactNode;
  author: ReactNode;
  /** The repository, linking to the pull request on its host. */
  source: ReactNode;
  updated: ReactNode;
  files: ReactNode;
  diffStat: ReactNode;
}) {
  return (
    <div className={cn(WORK_COLUMN_CLASS, "pt-4 pb-5")}>
      {back ? <div className="mb-2">{back}</div> : null}
      {title}
      <WorkByline>
        {author}
        {source}
        {updated}
        <span className="inline-flex shrink-0 items-baseline gap-2 tabular-nums">
          {files}
          {diffStat}
        </span>
      </WorkByline>
    </div>
  );
}

/** The tabs with the actions beside them, or above them where one line cannot hold both. */
export function PullRequestDetailToolbar({
  condensed = false,
  tabs,
  children,
}: {
  /** Scrolled, only this row is left of the header. */
  condensed?: boolean;
  tabs: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        WORK_COLUMN_CLASS,
        "flex min-w-0 justify-between gap-3",
        condensed
          ? "items-center py-2.5"
          : "flex-col-reverse pb-3 @2xl/work-detail:flex-row @2xl/work-detail:items-center",
      )}
    >
      {tabs}
      <div className="flex min-h-7 shrink-0 select-none items-center gap-1.5">{children}</div>
    </div>
  );
}

export function PullRequestDetailTabBar<Tab extends string>({
  tabs,
  value,
  onValueChange,
  onTabIntent,
  inert,
  leading,
}: {
  tabs: ReadonlyArray<{ readonly value: Tab; readonly label: string }>;
  value: Tab;
  onValueChange?: (tab: Tab) => void;
  onTabIntent?: (tab: Tab) => void;
  inert?: boolean;
  /** Before the tabs, such as the way back once the header is scrolled away. */
  leading?: ReactNode;
}) {
  const gt = useGT();
  const narrow = useMediaQuery("max-sm");
  // A pointer passing over a tab is not intent; it must rest like a list row does.
  const pointerIntent = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A rest timer still pending when the bar unmounts must not read for a closed panel.
  useEffect(() => () => clearTimeout(pointerIntent.current), []);
  return (
    <nav
      className="flex min-w-0 items-center gap-2"
      aria-label={gt`Pull request tabs`}
      inert={inert}
    >
      {leading}
      <ToggleGroup
        className="min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]"
        size={narrow ? "segmented" : "toolbar"}
        variant="segmented"
        value={[value]}
        onValueChange={(next) => {
          const nextTab = tabs.find((item) => item.value === next[0])?.value;
          if (nextTab) onValueChange?.(nextTab);
        }}
      >
        {tabs.map((tab) => (
          <Toggle
            key={tab.value}
            value={tab.value}
            onPointerEnter={
              onTabIntent
                ? () => {
                    clearTimeout(pointerIntent.current);
                    pointerIntent.current = setTimeout(() => onTabIntent(tab.value), 150);
                  }
                : undefined
            }
            onPointerLeave={onTabIntent ? () => clearTimeout(pointerIntent.current) : undefined}
            onFocus={onTabIntent ? () => onTabIntent(tab.value) : undefined}
          >
            {tab.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </nav>
  );
}
