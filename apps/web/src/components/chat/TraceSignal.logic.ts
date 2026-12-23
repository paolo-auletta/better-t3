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

/** One pass of light over the grid: when each cell lights, in steps, reading order. */
interface LightScene {
  readonly steps: ReadonlyArray<number>;
  readonly stepMs: number;
  readonly passes?: number;
}

const LIGHT_SCENES: ReadonlyArray<LightScene> = [
  // A coil that closes on the center, then a ring that opens from it.
  { steps: [0, 1, 2, 7, 8, 3, 6, 5, 4], stepMs: 100 },
  { steps: [2, 1, 2, 1, 0, 1, 2, 1, 2], stepMs: 170, passes: 2 },
  // A slanted wave, and the same wave coming back.
  { steps: [0, 1, 2, 1, 2, 3, 2, 3, 4], stepMs: 130 },
  { steps: [4, 3, 2, 3, 2, 1, 2, 1, 0], stepMs: 130 },
  // Two lights chasing each other around the edge.
  { steps: [0, 1, 2, 3, NaN, 3, 2, 1, 0], stepMs: 120, passes: 3 },
  // Columns filling at different times, then a line winding down the rows.
  { steps: [2, 4, 3, 1, 3, 2, 0, 2, 1], stepMs: 150 },
  { steps: [0, 1, 2, 5, 4, 3, 6, 7, 8], stepMs: 100 },
  // Corners and center trade places with the edges.
  { steps: [0, 1, 0, 1, 0, 1, 0, 1, 0], stepMs: 330, passes: 2 },
];

const LIGHT_SAMPLE_MS = 50;
const LIGHT_RISE_MS = 110;
const LIGHT_FALL_MS = 520;
const LIGHT_LOW = 0.18;

/** The light a busy grid loops through: each cell's opacity at even steps, first to last. */
export function busyLight(): { durationMs: number; levels: number[][] } {
  const lit: number[][] = Array.from({ length: 9 }, () => []);
  let start = 0;
  for (const { steps, stepMs, passes = 1 } of LIGHT_SCENES) {
    const passMs = (Math.max(...steps.filter((step) => !Number.isNaN(step))) + 1) * stepMs;
    for (let pass = 0; pass < passes; pass += 1) {
      steps.forEach((step, cell) => {
        if (!Number.isNaN(step)) lit[cell]!.push(start + step * stepMs);
      });
      start += passMs;
    }
    // A breath between scenes, short enough that the last light is still fading.
    start += 220;
  }
  const samples = Math.ceil(start / LIGHT_SAMPLE_MS);
  const durationMs = samples * LIGHT_SAMPLE_MS;
  const levels = lit.map((times) =>
    Array.from({ length: samples + 1 }, (_, sample) => {
      let level = 0;
      for (const time of times) {
        const age = (((sample * LIGHT_SAMPLE_MS - time) % durationMs) + durationMs) % durationMs;
        const glow =
          age > durationMs - LIGHT_RISE_MS
            ? 1 - (durationMs - age) / LIGHT_RISE_MS
            : Math.max(0, 1 - age / LIGHT_FALL_MS) ** 1.6;
        level = Math.max(level, glow);
      }
      return Number((LIGHT_LOW + (1 - LIGHT_LOW) * level).toFixed(3));
    }),
  );
  return { durationMs, levels };
}
