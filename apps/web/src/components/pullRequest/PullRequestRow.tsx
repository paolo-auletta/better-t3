import type { PullRequestAction } from "@t3tools/contracts/pullRequest";
import { type EnvironmentPullRequestEntry } from "@t3tools/client-runtime/pull-request-list-merge";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { msg, T, useMessages } from "gt-react";
import { EyeIcon, SearchIcon, type LucideIcon } from "lucide-react";
import { PullRequestChangeBreakdownStat } from "./PullRequestChangeBreakdownStat";
import { PullRequestStackPopover } from "./PullRequestStackPopover";
import {
  PullRequestSpeedActions,
  type PullRequestSpeedActionResult,
} from "./PullRequestSpeedActions";
import { memo, type ReactNode, type RefCallback } from "react";

import { cn } from "~/lib/utils";
import { getSourceControlPresentationForKind } from "~/sourceControlPresentation";

import { PullRequestChecksPopover } from "./PullRequestChecksPopover";
import { pullRequestPanelReference } from "./usePullRequestDetail";
import { openOnHostLabel, showPullRequestLinkContextMenu } from "./pullRequestLinkContextMenu";
import { PullRequestRowAuthor } from "./PullRequestListRow";
import { WORK_ROW_WIDE_CLASS, WorkListRow } from "../workList/WorkListRow";
import { WorkRowLabels } from "../workList/WorkRowLabels";
import { PullRequestPrivateMark } from "./PullRequestDetailLayout";
import {
  PullRequestStateGlyph,
  resolvePullRequestConflict,
  resolvePullRequestState,
  reviewDecisionPresentation,
} from "./pullRequestPresentation";
import type { PullRequestGlyphIcon } from "./pullRequestIcons";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** The words beside a status icon, once the list is wide enough to spell it out. */
function StatusWords({ children }: { children: ReactNode }) {
  return <span className="hidden min-w-0 truncate @4xl/work-list:inline">{children}</span>;
}

/**
 * What an open pull request waits on: conflicts first, then failing checks, requested changes, a
 * draft, your review, running checks, a missing review, and last ready or passing. Null when there
 * is nothing to say.
 */
function PullRequestRowStatus({ entry }: { entry: EnvironmentPullRequestEntry }) {
  const resolve = useMessages();
  if (entry.state !== "open") return null;
  const checks = (label: string) =>
    entry.checksState === undefined ? null : (
      <PullRequestChecksPopover
        align="end"
        checksState={entry.checksState}
        environmentId={entry.environmentId}
        reference={{
          ...pullRequestPanelReference({ ...entry, host: entry.host.toLowerCase() }),
          allowStale: false,
        }}
        label={<StatusWords>{label}</StatusWords>}
      />
    );
  const word = (
    { Icon, toneClassName }: { Icon: LucideIcon | PullRequestGlyphIcon; toneClassName?: string },
    label: string,
  ) => (
    <SharedTooltipTrigger
      render={<span className="flex min-w-0 items-center gap-1" />}
      label={label}
    >
      <Icon role="img" aria-label={label} className={cn("size-3.5 shrink-0", toneClassName)} />
      <StatusWords>
        <span aria-hidden>{label}</span>
      </StatusWords>
    </SharedTooltipTrigger>
  );
  // A draft's conflict outranks the draft here; the shared resolver hides it for other callers.
  const conflict = resolvePullRequestConflict({ ...entry, isDraft: false }, resolve);
  if (conflict) return word(conflict, conflict.label);
  if (entry.checksState === "failing") return checks(resolve(msg("Checks failing")));
  const review =
    entry.reviewDecision === undefined ? null : reviewDecisionPresentation(entry.reviewDecision);
  if (review && entry.reviewDecision === "changes-requested") {
    return word(review, resolve(review.label));
  }
  if (entry.isDraft) {
    const draft = resolvePullRequestState(entry, resolve);
    return word(draft, draft.label);
  }
  if (entry.viewerReviewRequested) return word({ Icon: EyeIcon }, resolve(msg("Your review")));
  if (entry.checksState === "pending") return checks(resolve(msg("Checks running")));
  if (review && entry.reviewDecision === "review-required") {
    return word(review, resolve(msg("Review required")));
  }
  if (review && entry.reviewDecision === "approved") {
    return checks(resolve(msg("Ready to merge"))) ?? word(review, resolve(review.label));
  }
  return checks(resolve(msg("Checks passing")));
}

export type PullRequestRowTarget = Pick<
  EnvironmentPullRequestEntry,
  "environmentId" | "projectId" | "host" | "repository" | "number"
>;

function PullRequestRowImpl({
  entry,
  selected,
  showProvider,
  environmentLabel,
  matchedElsewhere,
  statsKey,
  statsRef,
  onSelect,
  onIntent,
  hostActions,
  onActed,
  closing = false,
  sweeping = false,
  onCloseSweepStart,
}: {
  entry: EnvironmentPullRequestEntry;
  selected: boolean;
  showProvider: boolean;
  environmentLabel?: string;
  matchedElsewhere?: boolean;
  /** Visibility key for deferred line-count reads. */
  statsKey?: string;
  statsRef?: RefCallback<HTMLDivElement>;
  onSelect: (entry: PullRequestRowTarget) => void;
  /** The row the pointer or focus rests on, or null when it leaves. */
  onIntent?: (entry: PullRequestRowTarget | null) => void;
  hostActions: ReadonlySet<PullRequestAction>;
  onActed: (result: PullRequestSpeedActionResult) => void;
  closing?: boolean;
  sweeping?: boolean;
  onCloseSweepStart?: (entry: EnvironmentPullRequestEntry, event: PointerEvent) => void;
}) {
  const m = useMessages();
  const { Icon, providerName, terminology } = getSourceControlPresentationForKind(entry.provider);
  const reference = {
    projectId: entry.projectId,
    host: entry.host,
    repository: entry.repository,
    number: entry.number,
  };
  return (
    <WorkListRow
      ref={statsRef}
      data-pull-request-stats-key={statsKey}
      data-pull-request-key={statsKey}
      selected={selected}
      onOpen={() => onSelect(entry)}
      onIntent={(resting) => onIntent?.(resting ? entry : null)}
      glyph={<PullRequestStateGlyph state={entry.state} isDraft={entry.isDraft} />}
      number={
        <span
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void showPullRequestLinkContextMenu({
              url: entry.url,
              openLabel: openOnHostLabel(sourceControlClients.get(entry.provider), m),
              position: { x: event.clientX, y: event.clientY },
              source: contextMenuSourceOf(event),
            });
          }}
        >
          #{entry.number}
        </span>
      }
      title={entry.title}
      aside={
        <>
          {entry.visibility === "private" ? <PullRequestPrivateMark className="size-3" /> : null}
          {matchedElsewhere ? (
            <SharedTooltipTrigger
              render={<span className="inline-flex shrink-0" />}
              label={
                <>
                  <T>Matched in the description</T>
                </>
              }
            >
              <span className="sr-only">
                <T>matched in the description</T>
              </span>
              <SearchIcon aria-hidden className="size-3" />
            </SharedTooltipTrigger>
          ) : null}
          <WorkRowLabels labels={entry.labels} />
        </>
      }
      trailing={
        <>
          {entry.stack ? (
            <PullRequestStackPopover
              environmentId={entry.environmentId}
              reference={reference}
              membership={entry.stack}
              onSelect={(target) =>
                onSelect({ ...target, host: entry.host, environmentId: entry.environmentId })
              }
            />
          ) : null}
          <span className="hidden justify-end @3xl/work-list:inline-flex @4xl/work-list:min-w-24">
            <PullRequestChangeBreakdownStat
              environmentId={entry.environmentId}
              reference={reference}
              additions={entry.additions}
              deletions={entry.deletions}
              className="font-mono"
            />
          </span>
          {environmentLabel ? (
            <span className={cn(WORK_ROW_WIDE_CLASS, "max-w-28")}>
              <span dir="auto" className="truncate">
                {environmentLabel}
              </span>
            </span>
          ) : null}
          <SharedTooltipTrigger
            render={<span className={cn(WORK_ROW_WIDE_CLASS, "w-32 items-center gap-1.5")} />}
            label={showProvider ? `${providerName}, ${entry.repository}` : entry.repository}
          >
            {showProvider ? (
              <Icon role="img" aria-label={providerName} className="size-3 shrink-0" />
            ) : null}
            <span dir="ltr" className="truncate">
              {entry.repository.slice(entry.repository.lastIndexOf("/") + 1)}
            </span>
          </SharedTooltipTrigger>
          <span className="flex min-w-3.5 items-center @4xl/work-list:w-40">
            <PullRequestRowStatus entry={entry} />
          </span>
          <PullRequestRowAuthor actor={entry.author} labelClassName="sr-only" />
        </>
      }
      updatedAt={entry.updatedAt}
      actions={
        hostActions.size > 0 ? (
          <PullRequestSpeedActions
            entry={entry}
            hostActions={hostActions}
            terminology={terminology}
            onActed={onActed}
            closing={closing}
            sweeping={sweeping}
            {...(onCloseSweepStart ? { onCloseSweepStart } : {})}
          />
        ) : null
      }
    />
  );
}

export const PullRequestRow = memo(PullRequestRowImpl);
