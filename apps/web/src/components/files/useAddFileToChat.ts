import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { useGT } from "gt-react";

import { dismissChatOverlaysIn } from "~/components/chat/dismissChatOverlaysIn";
import { useComposerHandleContext } from "~/composerHandleContext";
import { toastManager } from "~/components/ui/toast";
import { useOwnerWindow } from "~/lib/ownerWindow";

/** Mentions a file the agent can read by path at the end of the draft. */
export function useAddFileToChat(): (path: string) => void {
  const gt = useGT();
  const view = useOwnerWindow();
  const composerRef = useComposerHandleContext();
  return (path) => {
    const composer = composerRef?.current;
    if (!composer) {
      toastManager.add({
        type: "error",
        title: gt`Unable to add to chat`,
        description: gt`Open a chat for this project and try again.`,
      });
      return;
    }
    const inserted = composer.insertTextAtEnd(`${serializeComposerFileLink(path)} `, {
      ensureLeadingBoundary: true,
    });
    if (!inserted) {
      toastManager.add({
        type: "error",
        title: gt`Unable to add to chat`,
        description: gt`The chat isn't ready to accept input right now.`,
      });
      return;
    }
    dismissChatOverlaysIn(view);
  };
}
