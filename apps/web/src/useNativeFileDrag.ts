import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { splitFilePathPosition } from "@t3tools/shared/fileLinks";
import { isMacPlatform, isWindowsPlatform } from "./lib/utils";
import { useAtomValue } from "@effect/atom-react";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useMessages, msg } from "gt-react";
import type { DragEvent } from "react";

import { hostEnvironmentIdAtom } from "./state/primaryEnvironment";
import { useEnvironmentScope } from "./state/session";
import { referenceDragProps, rememberDraggedFile } from "./components/chat/referenceDrag";
import { toastManager } from "./components/ui/toast";

export function useNativeFileDrag(
  environmentId: EnvironmentId | null | undefined,
  resolvePath: () => string | Promise<string>,
  /** Set where dropping the file on a chat should refer to it, so not in the composer itself. */
  referencePath?: string,
) {
  const m = useMessages();
  const hostEnvironmentId = useAtomValue(hostEnvironmentIdAtom);
  const canOperate = useEnvironmentScope(environmentId ?? null, AuthOrchestrationOperateScope);
  const enabled =
    typeof window.desktopBridge?.startFileDrag === "function" &&
    (isMacPlatform(navigator.platform) || isWindowsPlatform(navigator.platform)) &&
    environmentId != null &&
    environmentId === hostEnvironmentId &&
    canOperate;
  return {
    draggable: enabled || undefined,
    ...(referencePath === undefined
      ? {}
      : referenceDragProps({
          type: "file",
          environmentId: environmentId ?? null,
          path: referencePath,
        })),
    onDragStart: (event: DragEvent<HTMLElement>) => {
      if (!enabled) return;
      // Electron replaces the HTML drag with a native file drag.
      event.preventDefault();
      event.stopPropagation();
      // With the HTML drag gone, the press would select text until the system's drag takes over.
      const view = event.currentTarget.ownerDocument;
      const press = new AbortController();
      const endPress = () => press.abort();
      const { signal } = press;
      view.addEventListener("selectstart", (start) => start.preventDefault(), { signal });
      view.addEventListener("pointerup", endPress, { signal });
      view.addEventListener("pointerdown", endPress, { signal });
      let released = false;
      window.addEventListener("pointerup", () => (released = true), { once: true });
      void (async () => {
        const { path } = splitFilePathPosition(await resolvePath());
        if (released) return;
        const started = await window.desktopBridge?.startFileDrag({ environmentId, path });
        if (!started) throw new Error(m(msg("The file is unavailable on this computer.")));
        if (referencePath !== undefined) rememberDraggedFile(environmentId, path);
      })().catch((error: unknown) => {
        if (released) return;
        toastManager.add({
          type: "error",
          title: m(msg("Unable to drag file")),
          description: thrownErrorMessage(error, m) ?? m(msg("An error occurred.")),
        });
      });
    },
  };
}
