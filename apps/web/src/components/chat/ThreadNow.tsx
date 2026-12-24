import { TraceSignal } from "./TraceSignal";
import {
  createContext,
  use,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { ThreadSyncPhase } from "@t3tools/client-runtime/state/threads";

import { observeResize } from "~/lib/observeResize";
import { threadSyncLabel } from "../../threadSync";
import { cn } from "~/lib/utils";
import { useMessages } from "gt-react";

interface ThreadNowDisclosureState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly panelId: string;
}

const ThreadNowDisclosureContext = createContext<ThreadNowDisclosureState | null>(null);

export function useThreadNowDisclosure(): ThreadNowDisclosureState {
  const ctx = use(ThreadNowDisclosureContext);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const fallbackPanelId = useId();
  return ctx ?? { open: fallbackOpen, setOpen: setFallbackOpen, panelId: fallbackPanelId };
}

/** A line of thread state for the end of the timeline. */
export interface ThreadNowItem {
  readonly id: string;
  readonly icon: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly details?: ReactNode;
}

/** Matches ThreadStatusLine, so every line at the end of the timeline reads as one family. */
const lineClassName = cn(
  "mx-auto flex w-full min-w-0 max-w-(--chat-content-max-width) items-center gap-1.5 px-1 pb-2 text-xs text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0",
  // Inline actions keep their text size but get a finger-sized hit area on touch.
  "pointer-coarse:[&_[data-slot=inline-button]]:relative pointer-coarse:[&_[data-slot=inline-button]]:after:absolute pointer-coarse:[&_[data-slot=inline-button]]:after:-inset-x-1.5 pointer-coarse:[&_[data-slot=inline-button]]:after:-inset-y-3.5",
  "transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none",
);

/** One line of thread state at the end of the timeline: icon, title, detail, then actions. */
function ThreadNowLine({
  item,
  announce = false,
}: {
  readonly item: ThreadNowItem;
  /** Announces the line when it appears; only for something that needs the user. */
  readonly announce?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const textRef = useRef<HTMLSpanElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- only layout knows whether the text fits, and new text can overflow without a resize; actions that only repeat the text show when it does not fit
  useLayoutEffect(() => {
    const text = textRef.current;
    if (!text) return;
    const measure = () =>
      text.parentElement?.toggleAttribute("data-text-cut-off", text.scrollWidth > text.clientWidth);
    measure();
    return observeResize(text, measure);
  });
  return (
    <ThreadNowDisclosureContext value={{ open, setOpen, panelId }}>
      <div className="mx-auto w-full max-w-(--chat-content-max-width)">
        <div
          className={cn(
            lineClassName,
            // The size and columns of a work row, so waiting reads as the row the agent is on.
            "items-baseline gap-1.5 ps-0.5 text-sm leading-6 [&_svg]:size-4",
            open && item.details && "pb-0.5",
          )}
          data-thread-now-line="true"
        >
          <span aria-hidden className="flex h-4 w-4.5 shrink-0 items-center self-center">
            {item.icon}
          </span>
          {/* Actions stay outside the alert: their timer would be announced every second. */}
          <span
            role={announce ? "alert" : undefined}
            dir="auto"
            ref={textRef}
            className="min-w-0 truncate"
          >
            <span className="text-foreground/85">{item.title}</span>
            {item.description ? (
              <>
                {" "}
                <span className="ms-1 text-muted-foreground">{item.description}</span>
              </>
            ) : null}
          </span>
          {item.actions ? (
            <span className="ms-auto flex shrink-0 items-baseline gap-3 ps-4 text-xs">
              {item.actions}
            </span>
          ) : null}
        </div>
        {item.details}
      </div>
    </ThreadNowDisclosureContext>
  );
}

export function ThreadSyncStatus({ phase }: { readonly phase: ThreadSyncPhase }) {
  const m = useMessages();
  return (
    <div
      className={cn(lineClassName, "pb-0")}
      role={phase === "failed" ? "alert" : "status"}
      data-composer-sync-status={phase}
    >
      {phase === "failed" ? (
        <TraceSignal pattern="fail" className="text-destructive" />
      ) : (
        <TraceSignal pattern="wait" live />
      )}
      <span className="truncate">{threadSyncLabel(phase, m)}</span>
    </div>
  );
}

/**
 * What the thread is doing now, at the end of the timeline: what needs you, background work,
 * then the goal.
 */
export function ThreadNow({
  attention,
  work,
  goal,
}: {
  /** Something that needs you elsewhere, such as a subagent's question. */
  readonly attention: ThreadNowItem | null;
  readonly work: ThreadNowItem | null;
  readonly goal: ThreadNowItem | null;
}): ReactNode {
  return (
    <>
      {attention ? <ThreadNowLine item={attention} announce /> : null}
      {work ? <ThreadNowLine item={work} /> : null}
      {goal ? <ThreadNowLine item={goal} /> : null}
    </>
  );
}
