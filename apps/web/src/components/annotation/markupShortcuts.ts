import { matchesKeybindingShortcut, parseKeybindingShortcut } from "@t3tools/shared/keybindings";
import * as Schema from "effect/Schema";
import { shortcutConflictKey } from "~/keybindings";
import { useLocalStorage } from "~/hooks/useLocalStorage";

const MarkupModeSchema = Schema.Literals(["comment", "draw"]);
export type MarkupMode = typeof MarkupModeSchema.Type;

export const defaultMarkupKeys: Readonly<Record<MarkupMode, string>> = {
  comment: "mod+alt+c",
  // Not D: Command-Option-D hides the Dock on macOS.
  draw: "mod+alt+p",
};

const storageKeys: Readonly<Record<MarkupMode, string>> = {
  comment: "t3code.regionCommentShortcut",
  draw: "t3code.drawShortcut",
};

// These commands live in the custom client. The stock server rejects unknown commands.
export function useMarkupShortcuts() {
  const [comment, setComment] = useLocalStorage(
    storageKeys.comment,
    defaultMarkupKeys.comment,
    Schema.String,
  );
  const [draw, setDraw] = useLocalStorage(storageKeys.draw, defaultMarkupKeys.draw, Schema.String);
  const commentShortcut = markupShortcutFor("comment", comment);
  // An existing Comment binding can occupy the new Draw default. Borrow its old key until reset.
  const swapped =
    draw === defaultMarkupKeys.draw &&
    shortcutConflictKey(commentShortcut) === shortcutConflictKey(markupShortcutFor("draw", draw));
  const drawKey = swapped ? defaultMarkupKeys.comment : draw;
  return {
    comment: {
      key: comment,
      shortcut: commentShortcut,
      setKey: setComment,
      isDefault: comment === defaultMarkupKeys.comment,
    },
    draw: {
      key: drawKey,
      shortcut: markupShortcutFor("draw", drawKey),
      setKey: setDraw,
      isDefault: draw === defaultMarkupKeys.draw,
    },
    swapped,
  };
}

export function markupShortcutFor(mode: MarkupMode, key: string) {
  return parseKeybindingShortcut(key) ?? parseKeybindingShortcut(defaultMarkupKeys[mode])!;
}

/** Which of the two direct shortcuts a key press is, if either. */
export function useMarkupShortcutMatcher() {
  const { comment, draw } = useMarkupShortcuts();
  return (event: KeyboardEvent): MarkupMode | null =>
    matchesKeybindingShortcut(event, comment.shortcut, navigator.platform)
      ? "comment"
      : matchesKeybindingShortcut(event, draw.shortcut, navigator.platform)
        ? "draw"
        : null;
}

/** The one button opens with whatever was used last, commenting until then. */
export function useLastMarkupMode() {
  return useLocalStorage("t3code.markupEntryMode", "comment", MarkupModeSchema);
}
