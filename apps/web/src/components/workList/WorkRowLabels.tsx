import type { PullRequestLabel } from "@t3tools/contracts/pullRequest";

import { PullRequestLabelChip } from "../pullRequest/pullRequestPresentation";

/** A wide row's first two labels, and how many more there are. */
export function WorkRowLabels({
  labels,
}: {
  labels: ReadonlyArray<Pick<PullRequestLabel, "name" | "color" | "description">>;
}) {
  if (labels.length === 0) return null;
  const more = labels.length - 2;
  return (
    <span className="hidden shrink-0 items-center gap-1 @5xl/work-list:inline-flex">
      {labels.slice(0, 2).map((label) => (
        <PullRequestLabelChip key={label.name} label={label} className="max-w-32" />
      ))}
      {more > 0 ? <span className="shrink-0 tabular-nums">+{more}</span> : null}
    </span>
  );
}
