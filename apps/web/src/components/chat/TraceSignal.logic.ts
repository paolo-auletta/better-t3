import type { WorkEntryIconName } from "@t3tools/client-runtime/work-log/entry-icon";
import type { WorkLogPresentationEntry } from "@t3tools/client-runtime/work-log/presentation";

export type TracePattern = "think" | "look" | "work" | "wait" | "command" | "group";

export function tracePattern(icon: WorkEntryIconName): TracePattern {
  switch (icon) {
    case "terminal":
    case "code":
      return "command";
    case "brain":
      return "think";
    case "search":
    case "eye":
    case "globe":
    case "browser":
    case "computer":
    case "device":
      return "look";
    case "bot":
    case "message-circle":
      return "wait";
    default:
      return "work";
  }
}

export function traceGroupPattern(entries: ReadonlyArray<WorkLogPresentationEntry>): TracePattern {
  return entries.every((entry) => entry.itemType === "reasoning") ? "think" : "group";
}
