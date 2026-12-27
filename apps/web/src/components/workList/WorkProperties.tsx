import type { ReactNode } from "react";

/**
 * What an open pull request or issue is about at a glance. It stands beside the text once the
 * `work-detail` container has room, and above it as short rows until then.
 */
export function WorkDetailColumns({
  properties,
  children,
}: {
  properties: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="@3xl/work-detail:grid @3xl/work-detail:grid-cols-[minmax(0,1fr)_17rem] @3xl/work-detail:items-start">
      <aside className="space-y-1.5 px-4 pt-3 pb-1 @3xl/work-detail:sticky @3xl/work-detail:top-0 @3xl/work-detail:col-start-2 @3xl/work-detail:row-start-1 @3xl/work-detail:space-y-5 @3xl/work-detail:pt-3.5 @3xl/work-detail:pb-6">
        {properties}
      </aside>
      <div className="min-w-0 @3xl/work-detail:col-start-1 @3xl/work-detail:row-start-1">
        {children}
      </div>
    </div>
  );
}

export function WorkProperty({
  label,
  action,
  children,
}: {
  label: string;
  /** Changes the value, such as a picker's button. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-7 min-w-0 grid-cols-[6rem_minmax(0,max-content)_auto] items-center justify-start gap-x-2 text-xs sm:min-h-6 @3xl/work-detail:grid-cols-[minmax(0,1fr)_auto] @3xl/work-detail:justify-stretch @3xl/work-detail:gap-y-1.5">
      <span className="font-medium text-muted-foreground">{label}</span>
      <div className="min-w-0 @3xl/work-detail:col-span-full @3xl/work-detail:row-start-2">
        {children}
      </div>
      {action ? (
        <span className="inline-flex @3xl/work-detail:col-start-2 @3xl/work-detail:row-start-1">
          {action}
        </span>
      ) : null}
    </div>
  );
}

/** A property's value when there is none. */
export function WorkPropertyNone({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground/70">{children}</span>;
}

/** One value on its own line beside the text, or in a run of them above it. */
export function WorkPropertyList({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 @3xl/work-detail:flex-col @3xl/work-detail:items-stretch @3xl/work-detail:gap-2">
      {children}
    </div>
  );
}
