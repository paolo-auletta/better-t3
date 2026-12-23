import type { WorkEntryIconName } from "@t3tools/client-runtime/work-log/entry-icon";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";

// Each cell's phase in a cycle, in reading order. Null leaves a quiet cell.
const patterns = {
  think: [0, 1, 2, 7, null, 3, 6, 5, 4],
  scan: [0, 3, 6, 0, 3, 6, 0, 3, 6],
  build: [6, 6, 6, 3, 3, 3, 0, 0, 0],
  script: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  compact: [0, 3, 0, 3, 6, 3, 0, 3, 0],
  handoff: [0, 3, 6, 1, 4, 7, 0, 3, 6],
  agents: [0, null, 6, null, 3, null, 6, null, 0],
} as const;

const cells = Array.from({ length: 9 }, (_, i) => ({
  x: 1 + (i % 3) * 5,
  y: 1 + Math.floor(i / 3) * 5,
}));

export function tracePattern(icon: WorkEntryIconName) {
  switch (icon) {
    case "brain":
      return "think";
    case "bot":
      return "agents";
    case "search":
    case "eye":
    case "browser":
    case "globe":
      return "scan";
    case "hammer":
    case "wrench":
    case "square-pen":
    case "list-todo":
      return "build";
    case "message-circle":
      return "handoff";
    default:
      return "script";
  }
}

export function TraceSignal({ pattern }: { pattern: keyof typeof patterns }) {
  return (
    <svg
      ref={observeVisibleAnimation}
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="block size-4 shrink-0 text-foreground"
      data-trace-signal={pattern}
      fill="currentColor"
    >
      {cells.map(({ x, y }, index) => {
        const phase = patterns[pattern][index] ?? null;
        return (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width="3.75"
            height="3.75"
            rx="1.1"
            opacity={phase === 0 ? 0.95 : 0.2}
            className={phase === null ? undefined : "trace-cell"}
            style={{ animationDelay: ((phase ?? 0) - 9) * 160 + "ms" }}
          />
        );
      })}
    </svg>
  );
}
