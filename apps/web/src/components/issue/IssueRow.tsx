import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import { useGT } from "gt-react";
import { memo, type ComponentProps } from "react";

import { PullRequestActorAvatar } from "../pullRequest/pullRequestPresentation";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { WorkListRow } from "../workList/WorkListRow";

export type IssueRowTarget = Pick<
  EnvironmentIssueEntry,
  "environmentId" | "projectId" | "tracker" | "host" | "scope" | "key" | "url"
>;

/** The issue list's row, in the pull request list's shape: who has it where that names an author. */
function IssueRowImpl({
  entry,
  selected,
  showScope,
  project,
  environmentLabel,
  onSelect,
  onIntent,
}: {
  entry: EnvironmentIssueEntry;
  selected: boolean;
  /** Only when the list spans more than one scope, where the key alone is ambiguous. */
  showScope: boolean;
  project: ComponentProps<typeof WorkListRow>["project"];
  /** Names the server this row was read from, where the list spans more than one. */
  environmentLabel?: string | undefined;
  onSelect: (entry: IssueRowTarget) => void;
  onIntent?: (entry: IssueRowTarget | null) => void;
}) {
  const gt = useGT();
  return (
    <WorkListRow
      selected={selected}
      onOpen={() => onSelect(entry)}
      onIntent={(resting) => onIntent?.(resting ? entry : null)}
      title={entry.title}
      project={project}
      place={`${showScope ? `${entry.scope.slice(entry.scope.lastIndexOf("/") + 1)} ` : ""}${entry.displayKey}${environmentLabel ? `, ${environmentLabel}` : ""}`}
      aside={
        entry.assignees.length > 0 ? (
          <SharedTooltipTrigger
            render={<span className="flex items-center -space-x-1" />}
            label={gt`Assigned to ${{
              names: entry.assignees.map((assignee) => assignee.login).join(", "),
            }}`}
          >
            {entry.assignees.slice(0, 3).map((assignee) => (
              <PullRequestActorAvatar
                key={assignee.login}
                actor={assignee}
                className="ring-1 ring-background"
              />
            ))}
          </SharedTooltipTrigger>
        ) : null
      }
      updatedAt={entry.updatedAt}
    />
  );
}

export const IssueRow = memo(IssueRowImpl);
