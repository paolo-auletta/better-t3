import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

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

/** An icon button that opens one of the toolbar's menus. `active` marks a choice off its default. */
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
  /** Words beside the icon, only for something the person named, such as a saved view. */
  children?: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <MenuTrigger
          aria-label={label}
          render={
            <Button
              variant={active ? "secondary" : "ghost-muted"}
              size={children ? "default" : "icon"}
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

/** Whose work, what to look for and how to show it: the same row on both list pages. */
export function WorkListToolbar<Tab extends string>({
  tabsLabel,
  tabs,
  tab,
  onTab,
  search,
  actions,
  chips,
  onClearChips,
}: {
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
  return (
    <div className="@container/work-toolbar flex shrink-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label={tabsLabel}
          variant="segmented"
          size="toolbar"
          className="max-w-full shrink-0 @max-md/work-toolbar:w-full"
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
              className="@max-md/work-toolbar:min-w-0 @max-md/work-toolbar:flex-1"
            >
              {option.label}
            </Toggle>
          ))}
        </ToggleGroup>
        <div className="order-last flex min-w-0 basis-full @max-md/work-toolbar:order-none @max-md/work-toolbar:flex-1 @max-md/work-toolbar:basis-0 @2xl/work-toolbar:order-none @2xl/work-toolbar:ml-auto @2xl/work-toolbar:max-w-80 @2xl/work-toolbar:flex-1 @2xl/work-toolbar:basis-0">
          {search}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 @2xl/work-toolbar:ml-0">
          {actions}
        </div>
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
