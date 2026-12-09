import { T, useGT } from "gt-react";
import { useSyncExternalStore } from "react";

import {
  readVoiceCancelConfirmation,
  resolveVoiceCancelConfirmation,
  subscribeVoiceCancelConfirmation,
} from "../../speech/voiceCancelConfirmation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";

function formatElapsed(ms: number) {
  const seconds = Math.floor(ms / 1_000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Asks before a long recording is cancelled. Discard takes the initial focus, so Enter throws the
 * recording away and Escape (closing the dialog) keeps it going.
 */
export function VoiceCancelConfirmDialogHost() {
  const gt = useGT();
  const state = useSyncExternalStore(
    subscribeVoiceCancelConfirmation,
    readVoiceCancelConfirmation,
    readVoiceCancelConfirmation,
  );

  return (
    <AlertDialog
      open={state.open}
      onOpenChange={(open) => {
        if (!open) resolveVoiceCancelConfirmation(false);
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <T>Discard this recording?</T>
          </AlertDialogTitle>
          <AlertDialogDescription>
            {gt`You've been recording for ${{ elapsed: formatElapsed(state.elapsedMs) }}. What you've said so far won't be transcribed.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>
            <T>Keep recording</T>
          </AlertDialogClose>
          <AlertDialogAction onClick={() => resolveVoiceCancelConfirmation(true)}>
            <T>Discard</T>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
