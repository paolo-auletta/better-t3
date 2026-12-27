import { describe, expect, it } from "vite-plus/test";

import { groupIssuesByState } from "./issueStates.ts";
import { pullRequestLanes } from "./pullRequestLanes.ts";

type Entry = Parameters<typeof pullRequestLanes>[0][number]["entries"][number] & { id: string };
const entry = (id: string, rest: Partial<Entry> = {}): Entry => ({
  id,
  state: "open",
  isDraft: false,
  mergeability: "mergeable",
  ...rest,
});

describe("pullRequestLanes", () => {
  it("puts what waits on the reader first and keeps each group's order", () => {
    const lanes = pullRequestLanes([
      {
        key: "authored",
        entries: [
          entry("draft", { isDraft: true, checksState: "passing" }),
          entry("approved", { checksState: "passing", reviewDecision: "approved" }),
          entry("failing", { checksState: "failing" }),
          entry("no review needed", { checksState: "passing" }),
          entry("awaiting review", { checksState: "passing", reviewDecision: "review-required" }),
          entry("conflicting draft", { isDraft: true, mergeability: "conflicting" }),
          entry("merged", { state: "merged" }),
        ],
      },
      { key: "reviewRequested", entries: [entry("asked", { checksState: "failing" })] },
      {
        key: "others",
        entries: [
          entry("other"),
          entry("vetted", { checksState: "passing", reviewDecision: "approved" }),
          entry("broken", { checksState: "failing" }),
        ],
      },
    ]);
    expect(lanes.map((lane) => [lane.key, lane.entries.map(({ id }) => id)])).toEqual([
      ["review", ["asked"]],
      ["fix", ["failing", "conflicting draft"]],
      ["merge", ["approved", "no review needed"]],
      ["approved", ["vetted"]],
      ["waiting", ["draft", "awaiting review"]],
      ["unreviewed", ["other"]],
      ["author", ["broken"]],
      ["authored", ["merged"]],
    ]);
  });
});

describe("groupIssuesByState", () => {
  it("orders the names trackers use, with the backlog after unknown names and closed last", () => {
    const names = ["Backlog", "Open", "In Progress", "Todo", "In Review"];
    const groups = groupIssuesByState([
      { state: { category: "closed", name: "Done" } },
      ...names.map((name) => ({ state: { category: "open", name } as const })),
    ]);
    expect(groups.map((group) => group.state.name)).toEqual([
      "In Review",
      "In Progress",
      "Todo",
      "Open",
      "Backlog",
      "Done",
    ]);
  });
});
