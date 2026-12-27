import type { IssueState } from "@t3tools/contracts/issue";

/** Trackers name their own states and give no order, so the common names are placed by hand. */
const STAGES = [
  ["review", /review|test|qa/i],
  ["progress", /progress|doing|started|active/i],
  ["next", /todo|to do|ready|next|planned/i],
  ["backlog", /backlog|triage|later|icebox/i],
] as const;
const STAGE_ORDER = ["review", "progress", "next", "open", "backlog"] as const;
type IssueStage = (typeof STAGE_ORDER)[number];

/** How far along an open issue is, going by what its tracker calls the state. */
function issueStage(state: IssueState): IssueStage {
  return STAGES.find(([, names]) => names.test(state.name))?.[0] ?? "open";
}

const issueStateRank = (state: IssueState) =>
  state.category === "open" ? STAGE_ORDER.indexOf(issueStage(state)) : STAGE_ORDER.length;

/** Issues by the state their tracker names, the work under way first and closed issues last. */
export function groupIssuesByState<Entry extends { readonly state: IssueState }>(
  entries: ReadonlyArray<Entry>,
): ReadonlyArray<{ readonly state: IssueState; readonly entries: ReadonlyArray<Entry> }> {
  const groups = new Map<string, { state: IssueState; entries: Entry[] }>();
  for (const entry of entries) {
    const key = `${entry.state.category} ${entry.state.name.toLowerCase()}`;
    const held = groups.get(key);
    if (held) held.entries.push(entry);
    else groups.set(key, { state: entry.state, entries: [entry] });
  }
  return [...groups.values()].sort(
    (left, right) =>
      issueStateRank(left.state) - issueStateRank(right.state) ||
      left.state.name.localeCompare(right.state.name),
  );
}
