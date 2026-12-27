import type { IssueState } from "@t3tools/contracts/issue";

/** Trackers name their own states and give no order, so the common names are placed by hand. */
const STATE_ORDER = [
  /review|test|qa/i,
  /progress|doing|started|active/i,
  /todo|to do|ready|next|planned/i,
  /^(?!.*(?:backlog|triage|later|icebox)).*$/i,
] as const;

function issueStateRank(state: IssueState) {
  if (state.category !== "open") return STATE_ORDER.length + 1;
  const rank = STATE_ORDER.findIndex((names) => names.test(state.name));
  return rank === -1 ? STATE_ORDER.length : rank;
}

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
