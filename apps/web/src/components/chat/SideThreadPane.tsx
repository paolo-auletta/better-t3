import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { sideThreadKindOf } from "@t3tools/client-runtime/side-thread";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { ComposerHandleContext } from "../../composerHandleContext";
import type { SideChatParentPanel } from "../../lib/sideChatPane";
import { hostRightPanel, rightPanelHostRef, type ThreadSurface } from "../../rightPanelStore";
import { useQuietThreadProjection, useQuietThreadShell } from "../../state/entities";
import { useEnvironmentShellStatus } from "../../state/shell";
import { useEnvironmentThread } from "../../state/threads";
import {
  isThreadRouteSnapshotAuthoritative,
  resolveThreadRouteRenderState,
} from "../../threadRoutes";
import { useOpenThreadFamily, useThreadLoadFailure } from "../ThreadRouteView";
import { useThreadPopout } from "../../threadPopoutStore";
import ChatView from "../ChatView";
import { PoppedOutThreadState } from "../ThreadPopoutHost";
import { BackgroundThreadContext } from "./backgroundThread";
import { closeThreadFindIn } from "./threadFindStore";

/**
 * Leaves focus in the pane when its chat goes away under the user. Focus dropped to the page would
 * move to the main composer, along with the rest of the sentence.
 */
function keepFocusInPane(chat: HTMLDivElement) {
  const pane = chat.closest<HTMLElement>("[data-side-chat-pane]");
  return () => {
    if (!chat.contains(chat.ownerDocument.activeElement)) return;
    // After the commit, when the pane can take focus. A closed pane is detached and takes none.
    queueMicrotask(() => pane?.focus({ preventScroll: true }));
  };
}

/**
 * A side chat or a subagent as a tab: the thread's own chat, which decides its bottom, the
 * composer or the read-only bar, as it does on the main screen. The tab names it and its menu holds
 * its actions, so it has no header.
 */
export default function SideThreadPane(props: {
  /** The thread whose panel shows the tab. */
  readonly parentRef: ScopedThreadRef;
  readonly surface: ThreadSurface;
  readonly parentPanel: SideChatParentPanel;
}) {
  const { parentRef, surface } = props;
  const { threadId } = surface;
  const gt = useGT();
  const threadRef = scopeThreadRef(parentRef.environmentId, threadId);
  const poppedOut = useThreadPopout(threadRef) !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the parent panel as host in the panel store, and closes this side chat's find with its pane
  useEffect(() => {
    // A popped-out thread is not shown here, so its panel actions stay its own.
    if (poppedOut) return;
    const ref = scopeThreadRef(parentRef.environmentId, threadId);
    const unhost = hostRightPanel(ref, parentRef);
    return () => {
      unhost();
      // Crossing the sheet breakpoint remounts the pane in the same commit, which re-hosts it.
      queueMicrotask(() => {
        if (rightPanelHostRef(ref) === ref) closeThreadFindIn(scopedThreadKey(ref));
      });
    };
  }, [parentRef, poppedOut, threadId]);
  const shell = useQuietThreadShell(threadRef);
  const bootstrapComplete = isThreadRouteSnapshotAuthoritative(
    useEnvironmentShellStatus(parentRef.environmentId),
  );
  // The shell can leave an idle subagent out, so its own detail says whether it still exists.
  const unlistedDetail = useEnvironmentThread(
    shell === null ? parentRef.environmentId : null,
    shell === null ? threadId : null,
  );
  useOpenThreadFamily(threadRef, bootstrapComplete && shell === null);
  const renderState = resolveThreadRouteRenderState({
    bootstrapComplete,
    serverThreadExists: shell !== null,
    serverThreadDeleted: shell?.deletedAt != null,
    unlistedThreadDetail: unlistedDetail,
    draftThreadExists: false,
  });
  const loadFailure = useThreadLoadFailure(
    shell === null ? threadRef : null,
    renderState,
    unlistedDetail.error,
  );
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const thread = shell ?? projection?.thread ?? null;
  // `EnvironmentThreadShell` omits `creationSource`; read the underlying wire shell or projection thread.
  const threadMeta = shell?.source ?? projection?.thread ?? null;
  // A tab opens for side chats and subagents only, so an unloaded one is still one of them.
  const liveKind = sideThreadKindOf(threadMeta);
  // A deleted thread takes its data with it, so the tab remembers what it showed.
  const [shownKind, setShownKind] = useState(liveKind);
  if (liveKind !== null && liveKind !== shownKind) setShownKind(liveKind);
  const kind = liveKind ?? shownKind ?? "subagent";
  const isSideChat = kind === "side-chat";
  // A focused pane stays focusable when its chat comes back, or focus would drop to the page then.
  const [paneFocused, setPaneFocused] = useState(false);
  const title =
    thread === null
      ? isSideChat
        ? gt`Side chat`
        : gt`Subagent`
      : isSideChat
        ? thread.title
        : formatSubagentDisplayTitle(thread.title);

  return (
    <div
      data-side-chat-pane={threadId}
      data-testid="side-thread-pane"
      role="region"
      aria-label={title}
      tabIndex={paneFocused || thread === null || renderState === "missing" ? -1 : undefined}
      onFocus={(event) => {
        if (event.target === event.currentTarget) setPaneFocused(true);
      }}
      onBlur={(event) => {
        // Switching windows blurs the pane too, but it stays the active element.
        if (event.currentTarget.ownerDocument.activeElement !== event.currentTarget)
          setPaneFocused(false);
      }}
      className="flex h-full min-h-0 flex-col outline-none"
    >
      {renderState === "missing" ? (
        <p className="p-3 text-xs text-muted-foreground">
          {isSideChat ? (
            <T>This side chat was deleted.</T>
          ) : (
            <T>This thread is no longer available.</T>
          )}
        </p>
      ) : loadFailure !== null && thread === null ? (
        <p className="p-3 text-xs text-muted-foreground">
          <T>Could not load this thread</T>
        </p>
      ) : (renderState === "loading" || renderState === "failed") &&
        thread === null ? null : poppedOut ? (
        <PoppedOutThreadState threadRef={threadRef} />
      ) : (
        <BackgroundThreadContext value>
          <ComposerHandleContext value={null}>
            <div ref={keepFocusInPane} className="contents">
              <ChatView
                environmentId={parentRef.environmentId}
                threadId={threadId}
                routeKind="server"
                embedded={props.parentPanel}
              />
            </div>
          </ComposerHandleContext>
        </BackgroundThreadContext>
      )}
    </div>
  );
}
