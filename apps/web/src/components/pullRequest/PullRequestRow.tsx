import type { PullRequestAction } from "@t3tools/contracts/pullRequest";
import { type EnvironmentPullRequestEntry } from "@t3tools/client-runtime/pull-request-list-merge";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { T, useMessages } from "gt-react";
import { PullRequestChangeBreakdownStat } from "./PullRequestChangeBreakdownStat";
import { PullRequestStackPopover } from "./PullRequestStackPopover";
import {
  PullRequestSpeedActions,
  type PullRequestSpeedActionResult,
} from "./PullRequestSpeedActions";
import { memo, type ComponentProps, type RefCallback } from "react";

import { getSourceControlPresentationForKind } from "~/sourceControlPresentation";

import { PullRequestChecksPopover } from "./PullRequestChecksPopover";
import { pullRequestPanelReference } from "./usePullRequestDetail";
import { openOnHostLabel, showPullRequestLinkContextMenu } from "./pullRequestLinkContextMenu";
import { PullRequestRowAuthor } from "./PullRequestListRow";
import {
  pullRequestNeedsAuthor,
  pullRequestVerdict,
  type PullRequestVerdict,
} from "@t3tools/client-runtime/pull-request-verdict";
import { WorkListRow } from "../workList/WorkListRow";
import { PullRequestPrivateMark } from "./PullRequestDetailLayout";
import { PULL_REQUEST_VERDICTS } from "./pullRequestVerdictPresentation";

/** Groups whose heading already says where their pull requests stand, unless something is wrong. */
const SETTLED_LANES: ReadonlySet<string> = new Set(["review", "merge", "approved", "unreviewed"]);

/** The verdict in words, which open the checks where those decide it. */
function PullRequestRowStatus({
  entry,
  verdict,
}: {
  entry: EnvironmentPullRequestEntry;
  verdict: PullRequestVerdict;
}) {
  const resolve = useMessages();
  const { tone, words } = PULL_REQUEST_VERDICTS[verdict];
  const label = <span className={tone}>{resolve(words)}</span>;
  if (verdict !== "failing" && verdict !== "running") return label;
  return (
    <PullRequestChecksPopover
      align="end"
      checksState={verdict === "failing" ? "failing" : "pending"}
      environmentId={entry.environmentId}
      reference={{
        ...pullRequestPanelReference({ ...entry, host: entry.host.toLowerCase() }),
        allowStale: false,
      }}
      hideIcon
      label={label}
    />
  );
}

export type PullRequestRowTarget = Pick<
  EnvironmentPullRequestEntry,
  "environmentId" | "projectId" | "host" | "repository" | "number"
>;

function PullRequestRowImpl({
  entry,
  lane,
  authored,
  selected,
  project,
  showsSize,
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
  /** The key of the group it stands in. */
  lane: string;
  /** The reader wrote it, so its row does not name them. */
  authored: boolean;
  selected: boolean;
  project: ComponentProps<typeof WorkListRow>["project"];
  /** Line counts, only where the list is sorted by them. */
  showsSize: boolean;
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
  const { terminology } = getSourceControlPresentationForKind(entry.provider);
  const reference = {
    projectId: entry.projectId,
    host: entry.host,
    repository: entry.repository,
    number: entry.number,
  };
  const verdict = pullRequestVerdict({ ...entry, viewerIsAuthor: authored });
  return (
    <WorkListRow
      ref={statsRef}
      data-pull-request-stats-key={statsKey}
      data-pull-request-key={statsKey}
      selected={selected}
      onOpen={() => onSelect(entry)}
      onIntent={(resting) => onIntent?.(resting ? entry : null)}
      title={entry.title}
      project={project}
      place={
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
          {entry.repository.slice(entry.repository.lastIndexOf("/") + 1)} #{entry.number}
          {environmentLabel ? `, ${environmentLabel}` : null}
        </span>
      }
      aside={
        <>
          {matchedElsewhere ? (
            <span className="@max-md/work-list:hidden">
              <T>matched in the description</T>
            </span>
          ) : null}
          {showsSize ? (
            <PullRequestChangeBreakdownStat
              environmentId={entry.environmentId}
              reference={reference}
              additions={entry.additions}
              deletions={entry.deletions}
              className=""
            />
          ) : null}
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
          {entry.visibility === "private" ? <PullRequestPrivateMark className="size-3.5" /> : null}
          {SETTLED_LANES.has(lane) && !pullRequestNeedsAuthor(verdict) ? null : (
            <PullRequestRowStatus entry={entry} verdict={verdict} />
          )}
          {authored ? null : <PullRequestRowAuthor actor={entry.author} labelClassName="sr-only" />}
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
