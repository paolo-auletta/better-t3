import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { EmptyMedia } from "../ui/empty";

const GHOST_ROWS = [
  { title: "w-20", end: "w-5" },
  { title: "w-28", end: "w-7" },
  { title: "w-16", end: "w-4" },
] as const;

/**
 * Stands where pull requests, issues or their parts would be: what is missing, why, and the way
 * forward. `list` draws the faint rows of the list it replaces; `panel` is for a tab or section.
 */
export function WorkListEmpty({
  icon,
  title,
  description,
  layout = "panel",
  className,
  children,
  ...props
}: {
  icon: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  layout?: "list" | "panel";
  className?: string;
  /** Buttons, the most useful one first. */
  children?: ReactNode;
  role?: "status";
}) {
  return (
    <div
      data-slot="work-list-empty"
      className={cn(
        "flex w-full min-w-0 flex-col items-center px-6 text-center",
        layout === "list" ? "pt-20 pb-16" : "py-12",
        className,
      )}
      {...props}
    >
      <div className="relative flex items-center justify-center">
        {layout === "list" ? (
          <div
            aria-hidden
            className="absolute flex w-80 flex-col gap-2 [mask-image:linear-gradient(to_right,transparent,black_30%,black_70%,transparent)]"
          >
            {GHOST_ROWS.map((row, index) => (
              <div
                key={row.title}
                className={cn(
                  "flex h-8 items-center gap-2.5 rounded-lg border border-border bg-card/50 px-8",
                  index !== 1 && "opacity-55",
                )}
              >
                <span className="size-2.5 shrink-0 rounded-full bg-muted-foreground/25" />
                <span className={cn("h-1.5 rounded-full bg-muted-foreground/20", row.title)} />
                <span
                  className={cn("ml-auto h-1.5 rounded-full bg-muted-foreground/20", row.end)}
                />
              </div>
            ))}
          </div>
        ) : null}
        <EmptyMedia variant="icon" className="mb-0">
          {icon}
        </EmptyMedia>
      </div>
      <p className={cn("text-balance text-sm font-semibold", layout === "list" ? "mt-14" : "mt-5")}>
        {title}
      </p>
      {description ? (
        <div className="mt-1 max-w-sm text-pretty text-sm text-muted-foreground wrap-anywhere">
          {description}
        </div>
      ) : null}
      {children ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}
