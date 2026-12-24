import {
  BrainIcon,
  CheckIcon,
  CircleStopIcon,
  ClockIcon,
  GitForkIcon,
  LinkIcon,
  ListTreeIcon,
  LoaderCircleIcon,
  MessageCircleQuestionIcon,
  MonitorUpIcon,
  PlusIcon,
  SearchIcon,
  TargetIcon,
  TerminalIcon,
  WrenchIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { busyLight, type TracePattern } from "./TraceSignal.logic";

export const failedToolIconClassName = "text-tool-error-icon";

/** What each mark looks like once nothing runs. */
const restIcons: Record<TracePattern | "busy", LucideIcon> = {
  think: BrainIcon,
  look: SearchIcon,
  work: WrenchIcon,
  command: TerminalIcon,
  group: ListTreeIcon,
  stop: CircleStopIcon,
  done: CheckIcon,
  fail: XIcon,
  ask: MessageCircleQuestionIcon,
  goal: TargetIcon,
  fork: GitForkIcon,
  merge: PullRequestGlyph.merged,
  fresh: PlusIcon,
  move: MonitorUpIcon,
  link: LinkIcon,
  busy: LoaderCircleIcon,
  wait: ClockIcon,
};

// Each cell's phase in a cycle, in reading order; null leaves a quiet cell.
const WORK_CELLS = [6, 6, 6, 3, 3, 3, 0, 0, 0];
const livePhases: Partial<Record<TracePattern | "busy", ReadonlyArray<number | null>>> = {
  think: [0, 1, 2, 7, null, 3, 6, 5, 4],
  look: [0, 3, 6, 0, 3, 6, 0, 3, 6],
  wait: [5, 3, 5, 3, 0, 3, 5, 3, 5],
  ask: [5, 3, 5, 3, 0, 3, 5, 3, 5],
};

const cells = Array.from({ length: 9 }, (_, i) => ({
  x: 2.25 + (i % 3) * 4.25,
  y: 2.25 + Math.floor(i / 3) * 4.25,
}));

let busy: ReturnType<typeof busyLight> | null = null;

/** Many moves in one long loop, so a long wait does not repeat the same one. */
function playBusy(svg: SVGSVGElement | null) {
  if (!svg || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { durationMs, levels } = (busy ??= busyLight());
  const animations = Array.from(svg.children, (cell, index) => {
    const animation = cell.animate(
      { opacity: levels[index]! },
      { duration: durationMs, iterations: Infinity },
    );
    // Every grid shares one clock, so replacing the pill does not restart its light.
    animation.startTime = 0;
    return animation;
  });
  return () => {
    for (const animation of animations) animation.cancel();
  };
}

/** The one mark for agent activity: a grid of moving light while live, a plain icon otherwise. */
export function TraceSignal({
  pattern,
  live = false,
  className,
}: {
  pattern: TracePattern | "busy";
  live?: boolean;
  className?: string | undefined;
}) {
  if (!live) {
    const Icon = restIcons[pattern];
    return (
      <Icon
        aria-hidden="true"
        className={cn("block size-4 shrink-0 text-muted-foreground", className)}
        data-trace-signal={pattern}
      />
    );
  }
  const phases = livePhases[pattern] ?? WORK_CELLS;
  return (
    <svg
      ref={pattern === "busy" ? playBusy : observeVisibleAnimation}
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={cn("block size-4 shrink-0 text-foreground", className)}
      data-trace-signal={pattern}
      data-trace-live
      fill="currentColor"
    >
      {pattern === "command" ? (
        <>
          <path opacity="0.85" d="M2 3h2v2H2zM4 5h2v2H4zM6 7h2v2H6zM4 9h2v2H4zM2 11h2v2H2z" />
          <rect x="9" y="11" width="5" height="2" opacity="0.85" className="trace-cell" />
        </>
      ) : (
        cells.map(({ x, y }, index) => {
          const phase = pattern === "busy" ? null : (phases[index] ?? null);
          return (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width="3"
              height="3"
              rx="0.8"
              opacity={phase === 0 ? 0.9 : 0.2}
              className={phase === null ? undefined : "trace-cell"}
              style={phase === null ? undefined : { animationDelay: (phase - 9) * 160 + "ms" }}
            />
          );
        })
      )}
    </svg>
  );
}
