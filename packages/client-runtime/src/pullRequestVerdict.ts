import type { PullRequestRankStatus } from "./threadPullRequests.ts";

export type PullRequestVerdict =
  | "merged"
  | "closed"
  | "conflicts"
  | "failing"
  | "changes-requested"
  | "draft"
  | "awaiting-action"
  | "running"
  | "open-threads"
  | "your-review"
  | "awaiting-review"
  | "ready"
  | "passing"
  | "open";

/** The one thing a pull request waits on, worst first. The list and an open pull request share it. */
export function pullRequestVerdict(
  entry: PullRequestRankStatus & {
    readonly viewerReviewRequested?: boolean;
    readonly viewerIsAuthor?: boolean;
    /** Only an open pull request's own checks say so; a list reads them as passing. */
    readonly checksAwaitAction?: boolean;
    readonly openThreadsBlockMerge?: boolean;
  },
): PullRequestVerdict {
  if (entry.state !== "open") return entry.state;
  if (entry.mergeability === "conflicting") return "conflicts";
  if (entry.checksState === "failing") return "failing";
  if (entry.reviewDecision === "changes-requested") return "changes-requested";
  if (entry.isDraft) return "draft";
  if (entry.checksAwaitAction) return "awaiting-action";
  if (entry.viewerReviewRequested) return "your-review";
  if (entry.checksState === "pending") return "running";
  if (entry.openThreadsBlockMerge) return "open-threads";
  if (entry.reviewDecision === "review-required") return "awaiting-review";
  if (entry.reviewDecision === "approved") return "ready";
  if (entry.checksState !== "passing") return "open";
  // A repository that asks for no review reports no decision, so its author can merge.
  return entry.viewerIsAuthor && entry.mergeability === "mergeable" ? "ready" : "passing";
}

/** Whether the pull request's author has to act before anyone else can. */
export const pullRequestNeedsAuthor = (verdict: PullRequestVerdict) =>
  verdict === "conflicts" || verdict === "failing" || verdict === "changes-requested";
