import type * as React from "react";

import { cn } from "~/lib/utils";

function Kbd({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"kbd"> & {
  /**
   * `outline` draws a key, so the hint stays distinct inside surrounding text. `inline` is the bare
   * glyphs, for a hint inside a button.
   */
  variant?: "default" | "outline" | "inline";
}) {
  return (
    <kbd
      className={cn(
        // The system font draws key symbols at one size and weight; a chosen interface font may not.
        "pointer-events-none inline-flex select-none items-center justify-center gap-0.5 font-medium [font-family:system-ui] text-2xs [&_svg:not([class*='size-'])]:size-3",
        variant === "inline"
          ? "tracking-wide opacity-55"
          : "h-4.5 min-w-4.5 rounded-[5px] px-1 text-muted-foreground",
        variant === "outline" && "border border-foreground/12 px-1.5",
        variant === "default" && "bg-foreground/[0.06]",
        className,
      )}
      data-slot="kbd"
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn("inline-flex items-center gap-0.5", className)}
      data-slot="kbd-group"
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
