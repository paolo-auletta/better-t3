import * as Schema from "effect/Schema";
import { useLocalStorage } from "../hooks/useLocalStorage";

const TapKey = Schema.Literals(["MetaRight", "AltRight", "ControlRight", "off"]);
export const defaultTapKey = "MetaRight";
export const supportsDictationTap = () => /Mac/i.test(navigator.platform);

export function useDictationTap() {
  const [key, setKey] = useLocalStorage("t3code.dictationTap", defaultTapKey, TapKey);
  return [supportsDictationTap() ? key : "off", setKey] as const;
}
