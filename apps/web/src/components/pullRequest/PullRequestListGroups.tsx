import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestAction } from "@t3tools/contracts/pullRequest";
import { type EnvironmentPullRequestEntry } from "@t3tools/client-runtime/pull-request-list-merge";
import { useMessages } from "gt-react";
import { useDeferredValue, type ComponentProps, type ReactNode, type RefCallback } from "react";

import { cn } from "~/lib/utils";
import { WorkListGroup } from "../workList/WorkListGroup";
import {
  pullRequestEntryKey,
  scorePullRequestMatch,
  type PullRequestDisplayGroup,
} from "./pullRequestList.logic";
import { PullRequestRow, type PullRequestRowTarget } from "./PullRequestRow";
import {
  PullRequestSpeedModeProvider,
  type PullRequestSpeedActionResult,
} from "./PullRequestSpeedActions";

const MATCHED_ELSEWHERE_SCORE = 10;
const FIRST_PAINT_ROWS = 24;

function firstPaintGroups<Group extends { entries: ReadonlyArray<unknown> }>(
  groups: ReadonlyArray<Group>,
): ReadonlyArray<Group> {
  let left = FIRST_PAINT_ROWS;
  return groups.flatMap((group) => {
    const entries = group.entries.slice(0, left);
    left -= entries.length;
    return entries.length === 0 ? [] : [{ ...group, entries }];
  });
}

const FOLDED_STORAGE_KEY = "t3.pullRequests.foldedGroups";

export function PullRequestListGroups({
  groups,
  environmentLabels,
  query,
  selected,
  projectOf,
  showsSize,
  isAuthored,
  statsRef,
  onSelect,
  onIntent,
  hostActionsOf,
  onActed,
  closingKeys,
  sweepingKeys,
  onCloseSweepStart,
}: {
  groups: ReadonlyArray<PullRequestDisplayGroup<EnvironmentPullRequestEntry>>;
  /** Only when rows come from more than one server, so each says which. */
  environmentLabels: ReadonlyMap<EnvironmentId, string> | null;
  query: string;
  selected: {
    readonly environmentId: string | undefined;
    readonly repository: string;
    readonly host: string | undefined;
    readonly number: number;
  } | null;
  projectOf: (
    entry: EnvironmentPullRequestEntry,
  ) => ComponentProps<typeof PullRequestRow>["project"];
  /** Set where the list is sorted by line counts, which it otherwise neither shows nor reads. */
  showsSize: boolean;
  isAuthored: (entry: EnvironmentPullRequestEntry) => boolean;
  statsRef: RefCallback<HTMLDivElement>;
  onSelect: (entry: PullRequestRowTarget) => void;
  onIntent: (entry: PullRequestRowTarget | null) => void;
  hostActionsOf: (entry: EnvironmentPullRequestEntry) => ReadonlySet<PullRequestAction>;
  onActed: (result: PullRequestSpeedActionResult) => void;
  closingKeys: ReadonlySet<string>;
  sweepingKeys: ReadonlySet<string>;
  onCloseSweepStart: (entry: EnvironmentPullRequestEntry, event: PointerEvent) => void;
}) {
  // Every row mounts tooltips and actions; painting a first screenful before the rest keeps
  // opening the page from blocking on the whole list.
  const shownGroups = useDeferredValue(groups, firstPaintGroups(groups));
  const counts = new Map(groups.map((group) => [group.key, group.entries.length]));
  return (
    <PullRequestSpeedModeProvider>
      <div className={cn("space-y-8", sweepingKeys.size > 0 && "**:pointer-events-none")}>
        {shownGroups.map((group) => (
          <GroupFrame
            key={group.key}
            group={group}
            count={counts.get(group.key) ?? group.entries.length}
          >
            {group.entries.map((entry) => {
              const entryKey = pullRequestEntryKey(entry);
              const environmentLabel = environmentLabels?.get(entry.environmentId);
              return (
                <PullRequestRow
                  key={entryKey}
                  statsKey={entryKey}
                  {...(showsSize ? { statsRef } : {})}
                  entry={entry}
                  lane={group.key}
                  authored={isAuthored(entry)}
                  project={projectOf(entry)}
                  showsSize={showsSize}
                  {...(environmentLabel !== undefined ? { environmentLabel } : {})}
                  matchedElsewhere={
                    query.length > 0 &&
                    scorePullRequestMatch(entry, query) <= MATCHED_ELSEWHERE_SCORE
                  }
                  selected={
                    selected?.environmentId === entry.environmentId &&
                    selected.repository === entry.repository &&
                    selected.host?.toLowerCase() === entry.host.toLowerCase() &&
                    selected.number === entry.number
                  }
                  onSelect={onSelect}
                  onIntent={onIntent}
                  hostActions={hostActionsOf(entry)}
                  onActed={onActed}
                  closing={closingKeys.has(entryKey)}
                  sweeping={sweepingKeys.has(entryKey)}
                  onCloseSweepStart={onCloseSweepStart}
                />
              );
            })}
          </GroupFrame>
        ))}
      </div>
    </PullRequestSpeedModeProvider>
  );
}

function GroupFrame({
  group,
  count,
  children,
}: {
  group: { readonly key: string; readonly label: string };
  count: number;
  children: ReactNode;
}) {
  const resolve = useMessages();
  if (!group.label) return <div>{children}</div>;
  return (
    <WorkListGroup
      storageKey={FOLDED_STORAGE_KEY}
      id={group.key}
      label={resolve(group.label)}
      count={count}
    >
      {children}
    </WorkListGroup>
  );
}
