import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { deriveWaitingSubagents, shortSubagentName } from "./WaitingSubagents";

const agent = (id: string, title: string, runId: string, status = "running") =>
  ({
    id: `item-${id}`,
    type: "subagent",
    subagentId: id,
    childThreadId: `${id}-thread`,
    title,
    prompt: "",
    runId,
    status,
    startedAt: null,
  }) as never;
const task = (id: string) =>
  ({ taskId: id, itemId: `item-${id}`, kind: "subagent", description: "" }) as never;
const names = (tasks: never[], items: never[], runIsLive: boolean) =>
  deriveWaitingSubagents(EnvironmentId.make("mac"), tasks, items, runIsLive).agents.map(
    (waiting) => waiting.name,
  );

it("shortens a title to what tells it apart from the others", () => {
  const sol = "Council review PR #132, Sol round 7";
  const opus = "Council review PR #132, Opus round 7";
  expect(shortSubagentName(sol, [sol, opus])).toBe("Sol round 7");
  expect(shortSubagentName(sol, [sol])).toBe(sol);
  expect(shortSubagentName("Review", ["Review", "Review, again"])).toBe("Review");
});

it("lists tracked subagents and the live turn's own, but not one an old turn never closed", () => {
  const items = [
    agent("stale", "Stale", "r0"),
    agent("tracked", "Tracked", "r1"),
    agent("done", "Done", "r2", "completed"),
    agent("own", "Own", "r2"),
  ];
  expect(names([task("tracked")], items, true)).toEqual(["Tracked", "Own"]);
  expect(names([task("tracked")], items, false)).toEqual(["Tracked"]);
});
