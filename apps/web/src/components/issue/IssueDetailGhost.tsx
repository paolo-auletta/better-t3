import type { IssueListEntry } from "@t3tools/contracts/issue";
import { T, useGT, Var } from "gt-react";

import { RelativeTime } from "~/components/RelativeTime";
import { cn } from "~/lib/utils";

import { GhostBar } from "../pullRequest/PullRequestGhosts";
import { PullRequestActorLabel } from "../pullRequest/pullRequestPresentation";
import {
  WORK_COLUMN_CLASS,
  WorkByline,
  WorkFact,
  WorkFacts,
  WorkHeading,
} from "../workList/WorkPage";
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
      <div className="scrollbar-gutter-both min-h-0 overflow-hidden">
        <div className={cn(WORK_COLUMN_CLASS, "space-y-8 pt-4")}>
          <header>
            {seed ? (
              <>
                <WorkHeading title={seed.title} />
                <WorkByline>
                  <PullRequestActorLabel actor={seed.author} />
                  <span dir="ltr">{seed.scope.split("/").at(-1)}</span>
                  <span>
                    <T>
                      opened <Var>{<RelativeTime timestamp={seed.createdAt} />}</Var>
                    </T>
                  </span>
                </WorkByline>
              </>
            ) : (
              <>
                <GhostBar className="my-1 h-6 w-3/4" />
                <GhostBar className="mt-3 w-48" />
              </>
            )}
          </header>
          <div className="space-y-3">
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
