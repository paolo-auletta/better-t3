import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import {
  PullRequestFilterOptionIcon,
  type PullRequestFilterOption,
} from "./PullRequestListFilters";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { WorkListMenuTrigger } from "../workList/WorkListToolbar";

export function PullRequestCompactFilterMenu<Value extends string>({
  label,
  triggerIcon,
  triggerLabel,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  triggerIcon: ReactNode;
  /** Words beside the icon; without them it is one of a list toolbar's icon buttons. */
  triggerLabel?: string;
  value: Value;
  /** The first option is the default. */
  options: ReadonlyArray<PullRequestFilterOption<Value>>;
  onChange: (value: Value) => void;
  className?: string;
}) {
  const gt = useGT();
  const current = options.find((option) => option.value === value) ?? options[0];
  if (!current) return null;
  const named = gt`${{ label }}: ${{ value: current.label }}`;
  return (
    <Menu>
      {triggerLabel ? (
        <MenuTrigger
          aria-label={named}
          render={<Button variant="outline" size="xs" />}
          className={cn("min-w-0", className)}
        >
          {triggerIcon}
          <span>{triggerLabel}</span>
        </MenuTrigger>
      ) : (
        <WorkListMenuTrigger icon={triggerIcon} label={named} active={current !== options[0]}>
          <span className="hidden truncate @2xl/work-list:inline">{current.label}</span>
        </WorkListMenuTrigger>
      )}
      <MenuPopup align="start" side="bottom">
        <MenuRadioGroup value={value} onValueChange={(next) => onChange(next as Value)}>
          {options.map((option) => {
            const item = (
              <MenuRadioItem
                key={option.value}
                value={option.value}
                disabled={option.unavailable !== undefined}
                className="data-disabled:pointer-events-auto"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <PullRequestFilterOptionIcon option={option} />
                  {option.label}
                </span>
              </MenuRadioItem>
            );
            return option.unavailable === undefined ? (
              item
            ) : (
              <SharedTooltipTrigger
                key={option.value}
                render={item}
                label={option.unavailable}
                side="right"
                disabled={false}
              />
            );
          })}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
