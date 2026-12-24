import { ChevronDownIcon } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
} from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import "./StatusDock.css";

/** The surface of a notice, which stands on its own between the status pill and the composer. */
export const DOCK_SURFACE_CLASS =
  "pointer-events-auto mx-auto max-w-full overflow-hidden text-foreground";

/** A notice in a pill of its own, such as read aloud. */
export function StatusDockPill({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-dock-notice=""
      className={cn(
        DOCK_SURFACE_CLASS,
        "flex h-8 w-fit select-none items-center gap-2 rounded-full px-3.5",
        className,
      )}
      {...props}
    />
  );
}

/** Closes what was opened in the pill on a press anywhere outside it. */
export function useCloseOnOutsidePress(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  const onPress = useEffectEvent((event: PointerEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (ref.current?.closest('[data-activity="frame"]')?.contains(target)) return;
    // Its own tooltips render in portals.
    if (target.closest("[data-base-ui-portal]")) return;
    close();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for presses outside the open panel
  useEffect(() => {
    const ownerDocument = ref.current?.ownerDocument;
    if (!open || !ownerDocument) return;
    ownerDocument.addEventListener("pointerdown", onPress, true);
    return () => ownerDocument.removeEventListener("pointerdown", onPress, true);
  }, [open, ref]);
}

/** Sizes the frame to its natural content, never to its own animated box. */
export function measureDock(content: HTMLDivElement | null) {
  const frame = content?.parentElement;
  if (!content || !frame) return;
  const overlay = frame.closest<HTMLElement>("[data-chat-composer-overlay]");
  const measure = () => {
    // Emptied, the frame fades out at the size it had.
    if (content.offsetHeight === 0) return;
    frame.style.width = `${content.offsetWidth}px`;
    frame.style.height = `${content.offsetHeight}px`;
    // What someone opens lies over the messages; a card that waits for an answer must not hide them.
    const waits = content.querySelector("[data-dock-card]") !== null;
    overlay?.style.setProperty("--status-dock-height", `${waits ? content.offsetHeight : 32}px`);
  };
  measure();
  return observeResize(content, measure);
}

/**
 * Something the thread waits on the user for: the request with its answers, over a bar that names
 * it. Closed, only the bar stays. The dock's frame draws the surface around it.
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
      data-dock-card=""
      data-wide={wide ? "" : undefined}
      className="group/dock"
      {...props}
    >
      {/* The frame moves to the new size, so the panel itself must not. */}
      <CollapsiblePanel animate={false}>
        <div className="text-sm">{children}</div>
      </CollapsiblePanel>
      <div data-activity="summary">
        <CollapsibleTrigger
          type="button"
          data-activity="main"
          className="select-none"
          title={toggleTitle}
        >
          {icon}
          <span className="truncate">{label}</span>
          {position ? (
            <span className="shrink-0 text-muted-foreground tabular-nums">{position}</span>
          ) : null}
          <ChevronDownIcon
            aria-hidden
            className="text-muted-foreground group-not-data-open/dock:rotate-180"
          />
        </CollapsibleTrigger>
        {actions ? <span className="flex shrink-0 items-center pe-1">{actions}</span> : null}
      </div>
    </Collapsible>
  );
}
