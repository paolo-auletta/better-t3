import { useGT } from "gt-react";
import { LockIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { Badge } from "../ui/badge";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { WORK_COLUMN_CLASS } from "../workList/WorkPage";
import { PullRequestMetaLine } from "./pullRequestPresentation";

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
  title,
  author,
  updated,
  files,
  diffStat,
}: {
  title: ReactNode;
  author: ReactNode;
  updated: ReactNode;
  files: ReactNode;
  diffStat: ReactNode;
}) {
  return (
    <div className={cn(WORK_COLUMN_CLASS, "pt-1 pb-4")}>
      {title}
      <div className="mt-2 flex min-h-5 min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <PullRequestMetaLine className="max-w-full whitespace-nowrap">
          {author}
          {updated}
        </PullRequestMetaLine>
        <span className="inline-flex shrink-0 items-baseline gap-2 tabular-nums">
          {files}
          {diffStat}
        </span>
      </div>
    </div>
  );
}

export function PullRequestDetailTabBar<Tab extends string>({
  tabs,
  value,
  onValueChange,
  onTabIntent,
  inert,
  condensed = false,
  leading,
  children,
}: {
  tabs: ReadonlyArray<{ readonly value: Tab; readonly label: string }>;
  value: Tab;
  onValueChange?: (tab: Tab) => void;
  onTabIntent?: (tab: Tab) => void;
  inert?: boolean;
  /** Scrolled, the tabs share one row with the main action and the rest of the header is gone. */
  condensed?: boolean;
  /** Before the tabs while condensed, such as the way back. */
  leading?: ReactNode;
  children?: ReactNode;
}) {
  const gt = useGT();
  const narrow = useMediaQuery("max-sm");
  // A pointer passing over a tab is not intent; it must rest like a list row does.
  const pointerIntent = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A rest timer still pending when the bar unmounts must not read for a closed panel.
  useEffect(() => () => clearTimeout(pointerIntent.current), []);
  return (
    <nav
      className={cn(
        WORK_COLUMN_CLASS,
        "flex min-w-0 items-center gap-2",
        condensed ? "col-start-1 row-start-1 h-13" : "col-span-2 pb-3",
      )}
      aria-label={gt`Pull request tabs`}
      inert={inert}
    >
      {condensed ? leading : null}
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
      {children}
    </nav>
  );
}
