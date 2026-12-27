import * as Schema from "effect/Schema";
import { ChevronRightIcon } from "lucide-react";
import { useId, type ReactNode } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";

import { WORK_SECTION_TITLE_CLASS } from "./WorkPage";

const FoldedGroups = Schema.Array(Schema.String);
const NONE_FOLDED: ReadonlyArray<string> = [];

/** One titled run of rows. Folding it is remembered on this device. */
export function WorkListGroup({
  storageKey,
  id,
  icon,
  label,
  detail,
  count,
  children,
}: {
  /** One list's folded groups, so the two pages keep theirs apart. */
  storageKey: string;
  id: string;
  icon?: ReactNode;
  label: ReactNode;
  detail?: ReactNode;
  count: number;
  children: ReactNode;
}) {
  const [folded, setFolded] = useLocalStorage(storageKey, NONE_FOLDED, FoldedGroups);
  const open = !folded.includes(id);
  const panelId = useId();
  return (
    <section>
      <h2 className="mx-3 @max-md/work-list:mx-0 border-b border-border/60">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() =>
            setFolded((current) =>
              current.includes(id) ? current.filter((held) => held !== id) : [...current, id],
            )
          }
          className="group/fold flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-2 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {icon}
          <span className={cn(WORK_SECTION_TITLE_CLASS, "min-w-0 truncate")}>{label}</span>
          <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{count}</span>
          <ChevronRightIcon
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover/fold:text-foreground motion-reduce:transition-none",
              open && "rotate-90",
            )}
          />
          {detail ? (
            <span className="ml-auto min-w-0 truncate text-xs text-muted-foreground">{detail}</span>
          ) : null}
        </button>
      </h2>
      {open ? (
        <div id={panelId} className="flex flex-col pt-1">
          {children}
        </div>
      ) : null}
    </section>
  );
}
