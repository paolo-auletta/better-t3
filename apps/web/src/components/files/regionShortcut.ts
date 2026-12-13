import { parseKeybindingShortcut } from "@t3tools/shared/keybindings";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "~/hooks/useLocalStorage";

export const defaultRegionKey = "mod+alt+c";
// This command lives in the custom client. The stock server rejects unknown commands.
export function useRegionShortcut() {
  const [key, setKey] = useLocalStorage(
    "t3code.regionCommentShortcut",
    defaultRegionKey,
    Schema.String,
  );
  const shortcut = parseKeybindingShortcut(key) ?? parseKeybindingShortcut(defaultRegionKey)!;
  return { shortcut, key, setKey };
}
