import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { EmptyMedia } from "../ui/empty";

/**
 * Stands where pull requests, issues or their parts would be: what is missing, why, and the way
 * forward. `list` stands alone on the page.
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
        layout === "list" ? "py-20" : "py-12",
        className,
      )}
      {...props}
    >
      <EmptyMedia variant="icon" className="mb-0">
        {icon}
      </EmptyMedia>
      <p className="mt-5 text-balance text-sm font-semibold">{title}</p>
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
