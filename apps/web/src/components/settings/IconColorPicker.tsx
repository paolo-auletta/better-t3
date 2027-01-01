import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import { PROJECT_ICON_COLORS as palette } from "@t3tools/shared/mobileTheme";
import { nearestIconColor } from "@t3tools/client-runtime/icon-search";
import { useState } from "react";
import { T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { PROJECT_ICON_COLORS } from "../../projectIconColors";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { CustomShade } from "../ui/custom-shade";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

export function IconColorPicker({
  color,
  hex,
  onChange,
}: {
  color: ProjectIconColor;
  hex: string | undefined;
  onChange: (color: ProjectIconColor, hex?: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const option = PROJECT_ICON_COLORS.find((item) => item.value === color)!;
  const value = hex ?? palette[color];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button type="button" size="compact" variant="outline" aria-label={gt`Icon color`} />
        }
      >
        <span
          className="size-3 rounded-full ring-1 ring-foreground/10 ring-inset"
          style={{ backgroundColor: value }}
        />
        <span className="max-sm:sr-only">{hex?.toUpperCase() ?? m(option.label)}</span>
        <ChevronDownIcon aria-hidden className="size-3 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverPopup padding="compact" align="end" sideOffset={6} aria-label={gt`Icon color`}>
        <div className="w-54 space-y-3 pb-1">
          <div className="grid grid-cols-9" role="group" aria-label={gt`Icon color`}>
            {PROJECT_ICON_COLORS.map((item) => (
              <SharedTooltipTrigger
                key={item.value}
                label={m(item.label)}
                render={
                  <button
                    type="button"
                    aria-label={m(item.label)}
                    aria-pressed={!hex && color === item.value}
                    className="group grid size-6 cursor-pointer place-items-center rounded-full aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    onClick={() => {
                      onChange(item.value);
                      setOpen(false);
                    }}
                  >
                    <span
                      className={cn(
                        "size-3.5 rounded-full transition-transform group-hover:scale-110 motion-reduce:transition-none",
                        item.swatchClassName,
                      )}
                    />
                  </button>
                }
              />
            ))}
          </div>
          <CustomShade
            label={gt`Icon color`}
            initial={value}
            onChange={(next) => onChange(nearestIconColor(next), next)}
            onDone={() => setOpen(false)}
          >
            <span className="text-xs text-muted-foreground">
              <T>On this device</T>
            </span>
          </CustomShade>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
