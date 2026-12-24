import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { threadContextRecord } from "@t3tools/shared/composerContextReferences";
import { useGT, useMessages } from "gt-react";

import { useClosedViewStore } from "../../closedViewStore";
import { useComposerDraftStore } from "../../composerDraftStore";
import { getClientSettings } from "../../hooks/useSettings";
import { releaseComposerDraftUploads } from "../../lib/composerDraftUploads";
import { readLocalApi } from "../../localApi";
import { type ThreadSurface, useRightPanelStore } from "../../rightPanelStore";
import { readThreadShell } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { toastManager } from "../ui/toast";

/** What a side chat's tab menu offers beyond the actions every tab has. */
export function useSideChatTabActions(environmentId: EnvironmentId | null) {
  const gt = useGT();
  const m = useMessages();
  const canDelete = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const deleteThread = useAtomCommand(threadEnvironment.delete, { reportFailure: false });

  const addToChat = (parentRef: ScopedThreadRef, surface: ThreadSurface) => {
    const threadRef = scopeThreadRef(parentRef.environmentId, surface.threadId);
    const shell = readThreadShell(threadRef);
    if (shell === null) return;
    useComposerDraftStore
      .getState()
      .addThreadContexts(parentRef, [threadContextRecord(threadRef, shell.title)], {
        insertAtCaret: false,
      });
  };

  const deleteSideChat = async (parentRef: ScopedThreadRef, surface: ThreadSurface) => {
    const threadRef = scopeThreadRef(parentRef.environmentId, surface.threadId);
    const shell = readThreadShell(threadRef);
    if (shell === null) return;
    if (getClientSettings().confirmThreadDelete) {
      const api = readLocalApi();
      if (!api) return;
      const confirmed = await settlePromise(() =>
        api.dialogs.confirm(
          [
            gt`Delete side chat "${{ title: shell.title }}"?`,
            gt`This permanently clears its conversation history.`,
          ].join("\n"),
          { variant: "destructive" },
        ),
      );
      if (confirmed._tag === "Failure" || !confirmed.value) return;
    }
    const result = await deleteThread({
      environmentId: parentRef.environmentId,
      input: { threadId: surface.threadId },
    });
    if (result._tag === "Success") {
      releaseComposerDraftUploads(threadRef);
      useComposerDraftStore.getState().clearDraftThread(threadRef);
      useRightPanelStore.getState().closeSurface(parentRef, surface.id);
      useClosedViewStore.getState().forget({ kind: "panel-tab", threadRef: parentRef, surface });
    } else if (!isAtomCommandInterrupted(result)) {
      toastManager.add({
        type: "error",
        title: gt`Could not delete the side chat`,
        description: thrownErrorMessage(squashAtomCommandFailure(result), m),
      });
    }
  };

  return { canDelete, addToChat, deleteSideChat };
}
