import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";

/** Recordings at least this long ask before they're thrown away. */
export const CONFIRM_VOICE_CANCEL_AFTER_MS = 10_000;

export type VoiceCancelConfirmationState = {
  readonly open: boolean;
  /** How long the recording had run when you asked to cancel it. */
  readonly elapsedMs: number;
};

let state: VoiceCancelConfirmationState = { open: false, elapsedMs: 0 };
let discard: (() => void) | null = null;
const listeners = new Set<() => void>();

function publish(next: VoiceCancelConfirmationState) {
  state = next;
  for (const listener of listeners) listener();
}

/** The host subscribes while mounted; without one, cancelling never waits on a dialog. */
export function subscribeVoiceCancelConfirmation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) resolveVoiceCancelConfirmation(false);
  };
}

export function readVoiceCancelConfirmation(): VoiceCancelConfirmationState {
  return state;
}

export function isVoiceCancelConfirmationOpen(): boolean {
  return discard !== null;
}

/**
 * Cancels voice input, first asking in a dialog when a recording has run long enough that
 * losing it would hurt. While the dialog is up the recording keeps going.
 */
export function cancelVoiceInputWithConfirmation(input: {
  readonly state: VoiceInputState;
  readonly recordingStartedAt: number | null | undefined;
  readonly cancel: () => void;
}): void {
  const elapsedMs =
    input.state.phase === "recording" && input.recordingStartedAt != null
      ? Date.now() - input.recordingStartedAt
      : 0;
  if (elapsedMs < CONFIRM_VOICE_CANCEL_AFTER_MS || listeners.size === 0) {
    input.cancel();
    return;
  }
  if (discard) return;
  discard = input.cancel;
  publish({ open: true, elapsedMs });
}

/** `true` throws the recording away; `false` keeps it going. */
export function resolveVoiceCancelConfirmation(confirmed: boolean): void {
  const pending = discard;
  if (!pending) return;
  discard = null;
  publish({ ...state, open: false });
  if (confirmed) pending();
}
