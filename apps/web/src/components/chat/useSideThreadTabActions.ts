import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { isSubagentShellActive } from "@t3tools/client-runtime/state/thread-subagents";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { threadContextRecord } from "@t3tools/shared/composerContextReferences";
import { useGT, useMessages } from "gt-react";

import { useClosedViewStore } from "../../closedViewStore";
import { useComposerDraftStore } from "../../composerDraftStore";
import { getClientSettings } from "../../hooks/useSettings";
import { releaseComposerDraftUploads } from "../../lib/composerDraftUploads";
import { readLocalApi } from "../../localApi";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { type ThreadSurface, useRightPanelStore } from "../../rightPanelStore";
import { readThreadShell, readThreadSubagent } from "../../state/entities";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { toastManager } from "../ui/toast";
import {
  resolvePanelSubagentStopTarget,
  type PanelSubagentStopTarget,
} from "./threadSubagentsPanel.logic";

/** What the tab menu of a side chat or a subagent offers beyond the actions every tab has. */
export function useSideThreadTabActions(environmentId: EnvironmentId | null) {
  const gt = useGT();
  const m = useMessages();
  const canDelete = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const deleteThread = useAtomCommand(threadEnvironment.delete, { reportFailure: false });
  const interruptTurn = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  const stopWorkflow = useAtomCommand(orchestrationEnvironment.stopWorkflow, {
    reportFailure: false,
  });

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

  /** What stopping the tab's subagent would stop now, or null when it is not running. */
  const subagentStopTarget = (parentRef: ScopedThreadRef, surface: ThreadSurface) => {
    const { environmentId: tabEnvironmentId } = parentRef;
    const { threadId } = surface;
    const shell = readThreadShell(scopeThreadRef(tabEnvironmentId, threadId));
    if (shell === null) return null;
    const ownerId = shell.lineage.parentThreadId ?? parentRef.threadId;
    const subagent = readThreadSubagent(scopeThreadRef(tabEnvironmentId, ownerId), threadId);
    return resolvePanelSubagentStopTarget({
      subagent,
      childThreadId: threadId,
      childThread: shell.source,
      active: isSubagentShellActive(shell.source),
      canOperate: canDelete,
      canOperateWorkflow: appAtomRegistry.get(
        orchestrationEnvironment.stopWorkflow.permissionAtom(tabEnvironmentId),
      ),
    });
  };

  const stopSubagent = async (tabEnvironmentId: EnvironmentId, target: PanelSubagentStopTarget) => {
    const result =
      target.kind === "workflow"
        ? await stopWorkflow({ environmentId: tabEnvironmentId, input: target.input })
        : await interruptTurn({ environmentId: tabEnvironmentId, input: target.input });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add({
        type: "error",
        title:
          target.kind === "workflow" ? gt`Could not stop workflow` : gt`Could not stop subagent`,
      });
    }
  };

  return { canDelete, addToChat, deleteSideChat, subagentStopTarget, stopSubagent };
}
