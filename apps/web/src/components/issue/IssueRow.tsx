import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import { formatCount } from "@t3tools/shared/usageFormat";
import { MessageSquareIcon } from "lucide-react";
import { useGT } from "gt-react";
import { memo } from "react";

import { useFormattingLocale } from "~/i18n/I18nProvider";
import { cn } from "~/lib/utils";

import { PullRequestActorAvatar } from "../pullRequest/pullRequestPresentation";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { WORK_ROW_WIDE_CLASS, WorkListRow } from "../workList/WorkListRow";
import { WorkRowLabels } from "../workList/WorkRowLabels";
import { IssueStateGlyph, issueTrackerPresentation } from "./issuePresentation";

export type IssueRowTarget = Pick<
  EnvironmentIssueEntry,
  "environmentId" | "projectId" | "tracker" | "host" | "scope" | "key" | "url"
>;

/** The issue list's row, in the pull request list's shape: who has it where that names an author. */
function IssueRowImpl({
  entry,
  selected,
  showScope,
  showTracker,
  environmentLabel,
  onSelect,
  onIntent,
}: {
  entry: EnvironmentIssueEntry;
  selected: boolean;
  /** Only when the list spans more than one scope, where the key alone is ambiguous. */
  showScope: boolean;
  /** Only when the list spans more than one tracker or host. */
  showTracker: boolean;
  /** Names the server this row was read from, where the list spans more than one. */
  environmentLabel?: string | undefined;
  onSelect: (entry: IssueRowTarget) => void;
  onIntent?: (entry: IssueRowTarget | null) => void;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const tracker = issueTrackerPresentation(entry.tracker);
  return (
    <WorkListRow
      selected={selected}
      onOpen={() => onSelect(entry)}
      onIntent={(resting) => onIntent?.(resting ? entry : null)}
      glyph={<IssueStateGlyph state={entry.state} />}
      number={entry.displayKey}
      title={entry.title}
      aside={<WorkRowLabels labels={entry.labels} />}
      trailing={
        <>
          {entry.commentCount > 0 ? (
            <span className="hidden items-center gap-1 tabular-nums @2xl/work-list:inline-flex">
              <MessageSquareIcon aria-hidden className="size-3" />
              {formatCount(entry.commentCount, locale)}
            </span>
          ) : null}
          {environmentLabel ? (
            <span className={cn(WORK_ROW_WIDE_CLASS, "max-w-28")}>
              <span dir="auto" className="truncate">
                {environmentLabel}
              </span>
            </span>
          ) : null}
          {showScope || showTracker ? (
            <SharedTooltipTrigger
              render={<span className={cn(WORK_ROW_WIDE_CLASS, "w-32 items-center gap-1.5")} />}
              label={`${tracker.providerName}, ${entry.scope}`}
            >
              {showTracker ? (
                <tracker.Icon role="img" aria-label={tracker.providerName} className="size-3" />
              ) : null}
              <span dir="ltr" className="truncate">
                {entry.scope.slice(entry.scope.lastIndexOf("/") + 1)}
              </span>
            </SharedTooltipTrigger>
          ) : null}
          {entry.assignees.length > 0 ? (
            <SharedTooltipTrigger
              render={<span className="flex items-center -space-x-1" />}
              label={gt`Assignees: ${{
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
          ) : (
            <SharedTooltipTrigger
              render={
                <span
                  role="img"
                  aria-label={gt`No assignee`}
                  className="size-4 rounded-full border border-dashed border-muted-foreground/40"
                />
              }
              label={gt`No assignee`}
            />
          )}
        </>
      }
      updatedAt={entry.updatedAt}
    />
  );
}

export const IssueRow = memo(IssueRowImpl);
