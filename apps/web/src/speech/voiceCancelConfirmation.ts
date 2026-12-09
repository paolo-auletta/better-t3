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
// Stays set through the close animation: the click or Escape that closes the dialog must not
// also reach the popover or field underneath.
let active = false;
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
    if (listeners.size === 0) {
      resolveVoiceCancelConfirmation(false);
      active = false;
    }
  };
}

export function readVoiceCancelConfirmation(): VoiceCancelConfirmationState {
  return state;
}

/** True from the moment the dialog is asked for until it has finished closing. */
export function isVoiceCancelConfirmationOpen(): boolean {
  return active;
}

export function completeVoiceCancelConfirmationClose(): void {
  if (discard === null) active = false;
}

/** Whether cancelling now would ask first: a recording that has run 10 seconds or more. */
export function voiceCancelNeedsConfirmation(input: {
  readonly state: VoiceInputState;
  readonly recordingStartedAt: number | null | undefined;
}): boolean {
  return (
    input.state.phase === "recording" &&
    input.recordingStartedAt != null &&
    Date.now() - input.recordingStartedAt >= CONFIRM_VOICE_CANCEL_AFTER_MS
  );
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
  if (!voiceCancelNeedsConfirmation(input) || listeners.size === 0) {
    input.cancel();
    return;
  }
  if (active) return;
  discard = input.cancel;
  active = true;
  publish({ open: true, elapsedMs: Date.now() - (input.recordingStartedAt ?? Date.now()) });
}

/** `true` throws the recording away; `false` keeps it going. */
export function resolveVoiceCancelConfirmation(confirmed: boolean): void {
  const pending = discard;
  if (!pending) return;
  discard = null;
  publish({ ...state, open: false });
  if (confirmed) pending();
}
