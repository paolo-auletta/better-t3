import type { IssueListEntry } from "@t3tools/contracts/issue";
import { T, useGT, Var } from "gt-react";

import { RelativeTime } from "~/components/RelativeTime";
import { cn } from "~/lib/utils";

import { GhostBar } from "../pullRequest/PullRequestGhosts";
import { PullRequestActorLabel, PullRequestMetaLine } from "../pullRequest/pullRequestPresentation";
import { WORK_COLUMN_CLASS, WorkFact, WorkFacts, WorkHeading } from "../workList/WorkPage";
import { IssueStateGlyph } from "./issuePresentation";

/** The issue panel while its detail loads, showing what the list row already knows. */
export function IssueDetailGhost({ seed }: { seed?: IssueListEntry | null }) {
  const gt = useGT();
  return (
    <div
      role="status"
      aria-label={gt`Loading issue`}
      className="@container/work-detail flex h-full min-h-0 flex-col overflow-hidden bg-background"
    >
      <div className="scrollbar-gutter-both flex h-11 shrink-0 overflow-hidden items-center gap-1 px-4 text-xs font-medium text-muted-foreground @xl/work-detail:px-6">
        {seed ? (
          <>
            <span dir="ltr" className="truncate">
              {seed.scope}
            </span>
            <span className="shrink-0">{seed.displayKey}</span>
          </>
        ) : (
          <GhostBar className="w-32" />
        )}
      </div>
      <div className="scrollbar-gutter-both min-h-0 overflow-hidden">
        <div className={cn(WORK_COLUMN_CLASS, "space-y-8 pt-3")}>
          <header>
            {seed ? (
              <>
                <WorkHeading title={seed.title} />
                <PullRequestMetaLine className="mt-2 min-h-5 text-xs text-muted-foreground">
                  <PullRequestActorLabel actor={seed.author} />
                  <span>
                    <T>
                      opened <Var>{<RelativeTime timestamp={seed.createdAt} />}</Var>
                    </T>
                  </span>
                </PullRequestMetaLine>
              </>
            ) : (
              <>
                <GhostBar className="my-1 h-6 w-3/4" />
                <GhostBar className="mt-3 w-48" />
              </>
            )}
          </header>
          <div className="space-y-4">
            <div className="flex min-h-8 items-center gap-2.5 text-base font-semibold tracking-tight">
              {seed ? (
                <>
                  <IssueStateGlyph state={seed.state} />
                  {seed.state.name}
                </>
              ) : (
                <GhostBar className="h-4 w-28" />
              )}
            </div>
            <WorkFacts>
              <WorkFact label={gt`Assignees`}>
                <GhostBar className="w-32" />
              </WorkFact>
              <WorkFact label={gt`Labels`}>
                <GhostBar className="w-24" />
              </WorkFact>
            </WorkFacts>
          </div>
          <div className="space-y-3 motion-safe:animate-skeleton">
            <GhostBar className="w-full" />
            <GhostBar className="w-5/6" />
            <GhostBar className="w-2/3" />
            <GhostBar className="w-3/4" />
          </div>
        </div>
      </div>
    </div>
  );
}
