import { T, part, plural, useGT } from "gt-react";
import { ChevronDownIcon, MessagesSquareIcon, PaperclipIcon } from "lucide-react";

import { Button } from "../ui/button";
import { useThreadContextDragCount } from "./threadContextDrag";

export function WorkspaceFileDropOverlay() {
  return (
    <div
      className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary/60 bg-primary/[0.035]"
      data-chat-workspace-drop-overlay="true"
    >
      <div
        role="status"
        className="flex items-center gap-2 rounded-full border border-primary/25 bg-background/95 px-4 py-2.5 text-sm font-medium text-foreground shadow-lg"
      >
        <PaperclipIcon className="size-4 text-primary" aria-hidden="true" />
        <T>Drop files to attach</T>
      </div>
    </div>
  );
}

/** Shows while a sidebar thread is dragged over the chat, which marks itself `data-thread-context-over`. */
export function ThreadContextDropOverlay() {
  const gt = useGT();
  const count = useThreadContextDragCount();
  if (count === 0) return null;
  return (
    <div
      className="pointer-events-none absolute inset-2 z-40 hidden items-center justify-center rounded-2xl border-2 border-dashed border-primary/60 bg-primary/[0.035] in-data-[thread-context-over]:flex"
      data-chat-thread-context-drop-overlay="true"
    >
      <div
        role="status"
        className="flex items-center gap-2 rounded-full border border-primary/25 bg-background/95 px-4 py-2.5 text-sm font-medium text-foreground shadow-lg"
      >
        <MessagesSquareIcon className="size-4 text-primary" aria-hidden="true" />
        {gt`${plural(
          { count },
          {
            one: part`Drop chat to attach`,
            other: part`Drop ${{ count }} chats to attach`,
          },
        )}`}
      </div>
    </div>
  );
}

/**
 * Sits `bottom` pixels up, clear of the composer and its attached banners. The summary names
 * what waits at the end of the timeline, which is out of view while it shows.
 */
export function ScrollToEndButton(props: {
  readonly bottom: number;
  readonly summary: string | null;
  readonly onScrollToEnd: () => void;
}) {
  return (
    <div
      className="chat-scroll-to-bottom pointer-events-none absolute z-30 flex justify-center py-1.5"
      style={{ bottom: props.bottom }}
    >
      <Button
        data-scroll-to-end="true"
        onPointerDown={(event) => event.preventDefault()}
        onClick={props.onScrollToEnd}
        className="pointer-events-auto"
        size="xs"
        variant="glass"
      >
        <ChevronDownIcon className="size-3.5" />
        <T>Scroll to end</T>
        {props.summary === null ? null : (
          <span className="text-muted-foreground">
            <span aria-hidden>· </span>
            {props.summary}
          </span>
        )}
      </Button>
    </div>
  );
}
