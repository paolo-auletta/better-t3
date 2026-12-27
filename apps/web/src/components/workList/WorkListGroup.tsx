import * as Schema from "effect/Schema";
import { ChevronRightIcon } from "lucide-react";
import { useId, type ReactNode } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";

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
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() =>
            setFolded((current) =>
              current.includes(id) ? current.filter((held) => held !== id) : [...current, id],
            )
          }
          className="group/work-group flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md bg-muted/40 px-3 text-left text-xs font-medium outline-none hover:bg-muted/70 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ChevronRightIcon
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground/70 transition-transform motion-reduce:transition-none group-hover/work-group:text-foreground",
              open && "rotate-90",
            )}
          />
          {icon}
          <span className="shrink-0">{label}</span>
          <span className="shrink-0 font-normal tabular-nums text-muted-foreground">{count}</span>
          {detail ? (
            <span className="ml-auto min-w-0 truncate font-normal text-muted-foreground">
              {detail}
            </span>
          ) : null}
        </button>
      </h2>
      {open ? (
        <div id={panelId} className="pt-1">
          {children}
        </div>
      ) : null}
    </section>
  );
}
