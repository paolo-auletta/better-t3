import { T, useGT } from "gt-react";
import { MoreVertical } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

/** The More button that ends a right panel header, after the tree toggle, holding rarer actions. */
export function SurfaceMoreMenu(props: {
  readonly children: ReactNode;
  readonly label?: string;
  readonly onOpenChange?: (open: boolean) => void;
  /** Set while a setting in the menu hides content, so it shows with the menu closed. */
  readonly status?: ReactNode;
}) {
  const gt = useGT();
  return (
    <Menu {...(props.onOpenChange ? { onOpenChange: props.onOpenChange } : {})}>
      <SharedTooltipTrigger
        render={
          <MenuTrigger
            render={
              <Button
                variant={props.status ? "secondary" : "ghost"}
                size="icon-xs"
                type="button"
                className="shrink-0"
                aria-label={props.label ?? gt`More actions`}
              />
            }
          />
        }
        label={
          props.status ? (
            props.status
          ) : (
            <>
              <T context="more actions menu">More</T>
            </>
          )
        }
      >
        <MoreVertical />
      </SharedTooltipTrigger>
      <MenuPopup align="end" sideOffset={6}>
        {props.children}
      </MenuPopup>
    </Menu>
  );
}
