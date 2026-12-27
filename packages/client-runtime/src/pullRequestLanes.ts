import { msg } from "gt-i18n";

import { pullRequestAuthorPriority } from "./threadPullRequests.ts";

type LaneEntry = Parameters<typeof pullRequestAuthorPriority>[0];

/** What a pull request needs next from the person reading the list, most urgent first. */
const PULL_REQUEST_LANES = ["review", "fix", "merge", "waiting", "authored", "others"] as const;
export type PullRequestLane = (typeof PULL_REQUEST_LANES)[number];

const PULL_REQUEST_LANE_LABELS: Record<PullRequestLane, string> = {
  review: msg("Needs your review"),
  fix: msg("Needs fixing"),
  merge: msg("Ready to merge"),
  waiting: msg("In progress"),
  authored: msg("Authored"),
  others: msg("Others"),
};

/** The lane of a pull request its reader wrote. */
function pullRequestAuthorLane(entry: LaneEntry): PullRequestLane {
  if (entry.state !== "open") return "authored";
  // 0 to 2 are conflicts, requested changes and failing checks.
  const priority = pullRequestAuthorPriority(entry);
  if (priority <= 2) return "fix";
  if (priority === 5) return "merge";
  // A repository that asks for no review reports no decision at all.
  return !entry.isDraft &&
    entry.reviewDecision === undefined &&
    entry.checksState === "passing" &&
    entry.mergeability === "mergeable"
    ? "merge"
    : "waiting";
}

/** Splits groups made by involvement into lanes, keeping each group's order. */
export function pullRequestLanes<Entry extends LaneEntry>(
  groups: ReadonlyArray<{
    readonly key: "authored" | "reviewRequested" | "others";
    readonly entries: ReadonlyArray<Entry>;
  }>,
): ReadonlyArray<{
  readonly key: PullRequestLane;
  readonly label: string;
  readonly entries: ReadonlyArray<Entry>;
}> {
  const lanes = new Map<PullRequestLane, Entry[]>();
  for (const group of groups) {
    for (const entry of group.entries) {
      const lane =
        group.key === "authored"
          ? pullRequestAuthorLane(entry)
          : group.key === "reviewRequested"
            ? "review"
            : "others";
      const held = lanes.get(lane);
      if (held) held.push(entry);
      else lanes.set(lane, [entry]);
    }
  }
  return PULL_REQUEST_LANES.flatMap((key) => {
    const entries = lanes.get(key);
    return entries ? [{ key, label: PULL_REQUEST_LANE_LABELS[key], entries }] : [];
  });
}
