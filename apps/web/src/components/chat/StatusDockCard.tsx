import { ChevronDownIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";

/** The one surface of everything that shows above the composer. */
export const DOCK_SURFACE_CLASS =
  "pointer-events-auto mx-auto max-w-full overflow-hidden border border-border bg-card text-foreground shadow-lg shadow-black/20 dark:bg-(--surface-raised)";

/** What the thread is doing, in a pill above the composer. */
export function StatusDockPill({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        DOCK_SURFACE_CLASS,
        "flex h-8 w-fit select-none items-center gap-2 rounded-full px-3.5 text-sm",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Something the thread waits on the user for, above the composer: the request with its answers,
 * over a bar that names it. Closed, only the bar stays, as a pill.
 */
export function StatusDockCard({
  icon,
  label,
  position,
  toggleTitle,
  actions,
  wide = false,
  children,
  ...props
}: Omit<ComponentProps<typeof Collapsible>, "className" | "render"> & {
  icon: ReactNode;
  label: ReactNode;
  /** Which of several waiting requests this is, such as "1/3". */
  position?: string | null | undefined;
  /** Tooltip of the bar, which opens and closes the card. */
  toggleTitle?: string;
  actions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible
      render={
        <div
          className={cn(
            DOCK_SURFACE_CLASS,
            "group/dock w-fit rounded-2xl data-open:w-full",
            wide ? "data-open:max-w-xl" : "data-open:max-w-116",
          )}
        />
      }
      {...props}
    >
      <CollapsiblePanel>{children}</CollapsiblePanel>
      <div className="relative flex h-8 items-center justify-center group-data-open/dock:border-t group-data-open/dock:border-border/60 group-data-open/dock:bg-foreground/4">
        <CollapsibleTrigger
          type="button"
          className="flex h-full min-w-0 flex-1 select-none items-center justify-center gap-2 px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&>svg]:size-4 [&>svg]:shrink-0"
          title={toggleTitle}
        >
          {icon}
          <span className="min-w-0 truncate">{label}</span>
          {position ? (
            <span className="shrink-0 text-muted-foreground tabular-nums">{position}</span>
          ) : null}
          <ChevronDownIcon
            aria-hidden
            className="size-3.5! text-muted-foreground transition-transform duration-150 group-not-data-open/dock:rotate-180 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
        {actions ? <div className="absolute end-1.5 flex items-center">{actions}</div> : null}
      </div>
    </Collapsible>
  );
}
