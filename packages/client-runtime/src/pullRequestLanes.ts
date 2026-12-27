import { pullRequestNeedsAuthor, pullRequestVerdict } from "./pullRequestVerdict.ts";

type LaneEntry = Parameters<typeof pullRequestVerdict>[0];

/** What a list of pull requests is split into, starting with what waits on its reader. */
const PULL_REQUEST_LANES = [
  "review",
  "fix",
  "merge",
  "approved",
  "waiting",
  "unreviewed",
  "author",
  "authored",
  "others",
] as const;
export type PullRequestLane = (typeof PULL_REQUEST_LANES)[number];

function laneOf(group: "authored" | "reviewRequested" | "others", entry: LaneEntry) {
  if (entry.state !== "open") return group === "authored" ? "authored" : "others";
  if (group === "reviewRequested") return "review";
  const own = group === "authored";
  const verdict = pullRequestVerdict({ ...entry, viewerIsAuthor: own });
  if (verdict === "ready") return own ? "merge" : "approved";
  if (pullRequestNeedsAuthor(verdict)) return own ? "fix" : "author";
  if (own) return "waiting";
  return verdict === "draft" ? "author" : "unreviewed";
}

/** Splits groups made by involvement into lanes, keeping each group's order. */
export function pullRequestLanes<Entry extends LaneEntry>(
  groups: ReadonlyArray<{
    readonly key: "authored" | "reviewRequested" | "others";
    readonly entries: ReadonlyArray<Entry>;
  }>,
): ReadonlyArray<{ readonly key: PullRequestLane; readonly entries: ReadonlyArray<Entry> }> {
  const lanes = new Map<PullRequestLane, Entry[]>();
  for (const group of groups) {
    for (const entry of group.entries) {
      const lane = laneOf(group.key, entry);
      const held = lanes.get(lane);
      if (held) held.push(entry);
      else lanes.set(lane, [entry]);
    }
  }
  return PULL_REQUEST_LANES.flatMap((key) => {
    const entries = lanes.get(key);
    return entries ? [{ key, entries }] : [];
  });
}
