import { ChevronRightIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { WorkTitle } from "./WorkTitle";

/** The one column an open pull request or issue is read in, as Settings has its own. */
export const WORK_COLUMN_CLASS = "mx-auto w-full max-w-[53rem] px-4 @xl/work-detail:px-6";

export function WorkHeading({
  title,
  className,
  ...props
}: ComponentProps<"h1"> & { title: string }) {
  return (
    <h1
      className={cn(
        "min-w-0 flex-1 text-pretty text-xl font-semibold leading-snug tracking-tight text-foreground wrap-anywhere @2xl/work-detail:text-2xl @2xl/work-detail:leading-snug",
        className,
      )}
      dir={textDirection(title)}
      {...props}
    >
      <WorkTitle title={title} />
    </h1>
  );
}

/** The one line under a title: who, where, when and how much. */
export function WorkByline({ children }: { children: ReactNode }) {
  return (
    <div className="mt-2.5 flex min-h-5 min-w-0 flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export const WORK_SECTION_TITLE_CLASS = "text-base font-semibold tracking-tight text-foreground";

/** What to know at a glance: a name on the left, its value beside it, what changes it at the end. */
export function WorkFacts({ children }: { children: ReactNode }) {
  return (
    <dl className="border-y border-border/60 *:not-first:border-t *:not-first:border-border/50">
      {children}
    </dl>
  );
}

export function WorkFact({
  label,
  action,
  children,
}: {
  label: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-11 min-w-0 items-center gap-4 py-1.5 text-sm">
      <dt className="w-20 shrink-0 text-muted-foreground @xl/work-detail:w-24">{label}</dt>
      <dd className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">{children}</dd>
      {action ? <dd className="flex shrink-0 items-center">{action}</dd> : null}
    </div>
  );
}

/** Opens and closes the quiet part of a section, such as the checks that passed. */
export function WorkFold({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-sm text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        <ChevronRightIcon
          aria-hidden
          className={cn(
            "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
      </span>
      {children}
    </button>
  );
}
