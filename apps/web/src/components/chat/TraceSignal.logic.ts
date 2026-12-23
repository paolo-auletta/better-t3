import {
  workEntryIconName,
  type WorkEntryIconName,
} from "@t3tools/client-runtime/work-log/entry-icon";
import type { WorkLogPresentationEntry } from "@t3tools/client-runtime/work-log/presentation";

export type TracePattern = "think" | "look" | "work" | "wait";

export function tracePattern(icon: WorkEntryIconName): TracePattern {
  switch (icon) {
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

const byWeight: ReadonlyArray<TracePattern> = ["work", "look", "wait", "think"];

/** A group shows its weightiest step: one edit among ten reads makes it work. */
export function traceGroupPattern(entries: ReadonlyArray<WorkLogPresentationEntry>): TracePattern {
  const patterns = new Set(entries.map((entry) => tracePattern(workEntryIconName(entry))));
  return byWeight.find((pattern) => patterns.has(pattern)) ?? "work";
}
