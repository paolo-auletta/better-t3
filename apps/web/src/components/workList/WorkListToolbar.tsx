import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";

import { Button } from "../ui/button";
import { MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

export interface WorkListFilterChip {
  readonly key: string;
  /** Names the filter, for a screen reader and the tooltip. */
  readonly label: string;
  readonly value: string;
  readonly onRemove: () => void;
}

/** A button that opens one of the toolbar's menus. `active` marks a choice off its default. */
export function WorkListMenuTrigger({
  icon,
  label,
  tooltip = label,
  active = false,
  children,
}: {
  icon: ReactNode;
  label: string;
  tooltip?: ReactNode;
  active?: boolean;
  /** Words beside the icon, once there is room for them. */
  children?: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <MenuTrigger
          aria-label={label}
          render={
            <Button
              variant="outline"
              size={children ? "default" : "icon"}
              data-pressed={active ? "" : undefined}
            />
          }
        />
      }
      label={tooltip}
    >
      {icon}
      {children}
    </SharedTooltipTrigger>
  );
}

/** The page's title and how it is shown, over whose work it lists and what to look for. */
export function WorkListToolbar<Tab extends string>({
  title,
  tabsLabel,
  tabs,
  tab,
  onTab,
  search,
  actions,
  chips,
  onClearChips,
}: {
  title: ReactNode;
  tabsLabel: string;
  tabs: ReadonlyArray<{ readonly value: Tab; readonly label: string }>;
  tab: Tab;
  onTab: (tab: Tab) => void;
  search: ReactNode;
  actions: ReactNode;
  chips: ReadonlyArray<WorkListFilterChip>;
  onClearChips: () => void;
}) {
  const gt = useGT();
  const narrow = useMediaQuery("max-sm");
  return (
    <div className="flex shrink-0 flex-col gap-3 px-3 @max-md/work-list:px-0">
      <div className="flex min-h-8 min-w-0 items-center justify-between gap-3">
        <h1 className="shrink-0 text-xl font-semibold tracking-tight @2xl/work-list:text-2xl">
          {title}
        </h1>
        <div className="flex shrink-0 items-center gap-1.5 @2xl/work-list:gap-2">{actions}</div>
      </div>
      <div className="flex min-w-0 flex-col gap-2 @xl/work-list:flex-row @xl/work-list:items-center">
        <ToggleGroup
          aria-label={tabsLabel}
          variant="segmented"
          size={narrow ? "segmented" : "toolbar"}
          className="w-full shrink-0 overflow-x-auto [scrollbar-width:none] @xl/work-list:w-auto"
          value={[tab]}
          onValueChange={(next) => {
            const picked = tabs.find((option) => option.value === next[0]);
            if (picked) onTab(picked.value);
          }}
        >
          {tabs.map((option) => (
            <Toggle
              key={option.value}
              value={option.value}
              className="min-w-fit flex-1 @xl/work-list:flex-none"
            >
              {option.label}
            </Toggle>
          ))}
        </ToggleGroup>
        <div className="flex min-w-0 flex-1">{search}</div>
      </div>
      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <Button
              key={chip.key}
              size="xs"
              variant="outline"
              className="max-w-full"
              aria-label={gt`Remove filter ${{ label: chip.label }}: ${{ value: chip.value }}`}
              onClick={chip.onRemove}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 font-normal text-muted-foreground">{chip.label}</span>
                <span dir="auto" className="min-w-0 max-w-48 truncate">
                  {chip.value}
                </span>
                <XIcon aria-hidden className="size-3 text-muted-foreground" />
              </span>
            </Button>
          ))}
          {chips.length > 1 ? (
            <Button size="xs" variant="ghost-muted" onClick={onClearChips}>
              <T>Clear all</T>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
