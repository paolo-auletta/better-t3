import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { PullRequestListEntry, PullRequestSummary } from "@t3tools/contracts/pullRequest";
import { ArrowLeftIcon, EllipsisIcon, ExternalLinkIcon, PanelRightIcon } from "lucide-react";
import { msg, T, useGT, useMessages, Var, select, plural, part } from "gt-react";
import type { ReactNode } from "react";
import {
  sourceControlClients,
  type ChangeRequestTerminology,
} from "@t3tools/client-runtime/source-control-clients";

import { useOpenLink } from "~/browser/useOpenLink";
import { useFormattingLocale } from "~/i18n/I18nProvider";
import { cn } from "~/lib/utils";
import { RelativeTime } from "~/components/RelativeTime";

import {
  WORK_COLUMN_CLASS,
  WORK_SECTION_TITLE_CLASS,
  WorkFact,
  WorkFacts,
  WorkHeading,
} from "../workList/WorkPage";
import { Button, InlineButton } from "../ui/button";
import { PullRequestDetailHeaderBody, PullRequestDetailTabBar } from "./PullRequestDetailLayout";
import { PullRequestActorLabel, PullRequestDiffStat } from "./pullRequestPresentation";
import { resolveFilterOptions } from "./pullRequestListOptions";

import { changeRequestTermKind } from "./changeRequestTerm";

export function GhostBar({ className }: { className?: string | undefined }) {
  return <span aria-hidden className={cn("block h-3 rounded bg-muted-foreground/10", className)} />;
}

const TITLE_WIDTHS = ["w-3/5", "w-2/5", "w-1/2", "w-2/3", "w-2/5", "w-3/5", "w-1/2"];
const META_WIDTHS = ["w-2/5", "w-1/3", "w-2/5", "w-1/4", "w-1/3", "w-2/5", "w-1/3"];
const DEFAULT_DETAIL_TABS = [
  { value: "summary", label: msg({ context: "pull request tab" })`Summary` },
  { value: "timeline", label: msg({ context: "pull request tab" })`Timeline` },
  { value: "code", label: msg({ context: "pull request tab" })`Code` },
] as const;

export function PullRequestListGhost({
  rows = 7,
  caption,
  ariaLabel,
}: {
  rows?: number;
  caption?: string;
  ariaLabel?: string;
}) {
  const gt = useGT();
  return (
    <div
      role="status"
      aria-label={ariaLabel ?? caption ?? gt`Loading pull requests`}
      className="space-y-0.5"
    >
      {/* Outside the pulse so the explanation stays readable. */}
      {caption ? (
        <p className="flex min-h-10 items-center border-b border-border/60 px-3 text-sm text-muted-foreground">
          {caption}
        </p>
      ) : null}
      <div className="motion-safe:animate-skeleton space-y-0.5">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex gap-3 px-3 py-2.5">
            <GhostBar className="mt-0.5 size-4 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex h-5 items-center">
                <GhostBar className={TITLE_WIDTHS[index % TITLE_WIDTHS.length]} />
              </div>
              <div className="flex h-4 items-center">
                <GhostBar className={cn("h-2.5", META_WIDTHS[index % META_WIDTHS.length])} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PullRequestDetailGhost({
  seed: entry,
  summary,
  actions,
  tabs: requestedTabs,
  activeTab,
  number,
  onBack,
  onClose,
  threadRef = null,
}: {
  seed?: PullRequestListEntry | null;
  summary?: PullRequestSummary | null;
  actions?: ReactNode;
  tabs?: ReadonlyArray<{ value: string; label: string }>;
  activeTab?: string;
  number?: number;
  onBack?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
  threadRef?: ScopedThreadRef | null | undefined;
}) {
  const gt = useGT();
  const formatCount = new Intl.NumberFormat(useFormattingLocale()).format;
  const resolve = useMessages();
  const openLink = useOpenLink(threadRef);
  const tabs = requestedTabs ?? resolveFilterOptions(DEFAULT_DETAIL_TABS, resolve);
  const seed = summary
    ? {
        ...entry,
        ...summary,
        isDraft: summary.isDraft ?? entry?.isDraft,
      }
    : entry;
  const terminology = sourceControlClients.get(seed?.provider).changeRequest;
  const changedFiles = summary?.changedFiles ?? null;
  const selectedTab =
    tabs.find((item) => item.value === activeTab)?.value ?? tabs[0]?.value ?? "summary";

  return (
    <div
      role="status"
      aria-label={gt`Loading ${select(
        { term: changeRequestTermKind(terminology) },
        {
          mr: "merge request",
          cr: "change request",
          other: "pull request",
        },
      )}`}
      className={cn(
        "@container/work-detail flex h-full min-h-0 flex-col overflow-hidden bg-background",
        !seed && "motion-safe:animate-skeleton",
      )}
    >
      <div className="scrollbar-gutter-both @container/pr-header shrink-0 overflow-hidden border-b border-border/60">
        <div className="mx-auto grid max-w-[53rem] grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2">
          <div className="grid h-11 min-w-0 items-center overflow-hidden pl-4 @xl/work-detail:pl-6">
            <div className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground sm:text-xs">
              {onBack ? (
                <Button
                  size="icon-micro"
                  variant="ghost-muted"
                  className="-ml-1.5"
                  onClick={onBack}
                  aria-label={gt`Back to this thread's pull requests`}
                >
                  <ArrowLeftIcon aria-hidden className="size-3.5" />
                </Button>
              ) : null}
              {seed ? (
                <>
                  <span className="min-w-0 truncate font-medium">{seed.repository}</span>
                  <InlineButton
                    onClick={(event) => void openLink(seed.url, { event }).catch(console.error)}
                    onAuxClick={(event) => {
                      if (event.button === 1)
                        void openLink(seed.url, { event }).catch(console.error);
                    }}
                    aria-label={gt`Open ${select(
                      { term: changeRequestTermKind(terminology) },
                      {
                        mr: "merge request",
                        cr: "change request",
                        other: "pull request",
                      },
                    )} #${{ number: seed.number }} on host`}
                  >
                    <span className="text-muted-foreground">#{seed.number}</span>
                    <ExternalLinkIcon aria-hidden className="size-2.5" />
                  </InlineButton>
                </>
              ) : (
                <>
                  <GhostBar className="w-24" />
                  <span className="shrink-0 text-xs text-muted-foreground">#{number ?? "…"}</span>
                </>
              )}
            </div>
          </div>
          <div className="mr-4 flex h-11 shrink-0 items-center justify-end gap-1.5 @xl/work-detail:mr-6">
            {actions ?? <GhostBar className="h-6 w-16 rounded-md" />}
            <Button
              size="icon-xs"
              variant="ghost"
              disabled
              aria-label={gt`${select(
                { term: changeRequestTermKind(terminology) },
                {
                  mr: "Merge request",
                  cr: "Change request",
                  other: "Pull request",
                },
              )} actions loading`}
            >
              <EllipsisIcon aria-hidden className="size-4" />
            </Button>
            {onClose ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Collapse ${select(
                  { term: changeRequestTermKind(terminology) },
                  {
                    mr: "merge request",
                    cr: "change request",
                    other: "pull request",
                  },
                )} panel`}
                onClick={onClose}
              >
                <PanelRightIcon aria-hidden className="size-3.5" />
              </Button>
            ) : null}
          </div>

          <div className="col-span-2 grid grid-rows-[1fr]">
            <div className="min-h-0 overflow-hidden">
              <PullRequestDetailHeaderBody
                title={
                  seed ? (
                    <div>
                      <WorkHeading title={seed.title} />
                    </div>
                  ) : (
                    <GhostBar className="my-1 h-6 w-4/5 max-w-md" />
                  )
                }
                author={
                  seed ? (
                    <PullRequestActorLabel actor={seed.author ?? null} tooltip={false} />
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <GhostBar className="size-4 rounded-full" />
                      <GhostBar className="h-3 w-14" />
                    </span>
                  )
                }
                updated={
                  seed ? (
                    <span>
                      <T context="followed by a relative time such as 5m ago or just now">
                        updated{" "}
                        <Var>
                          <RelativeTime timestamp={seed.updatedAt} />
                        </Var>
                      </T>
                    </span>
                  ) : (
                    <GhostBar className="h-3 w-16" />
                  )
                }
                files={
                  changedFiles === null ? (
                    <GhostBar className="h-3 w-10" />
                  ) : (
                    gt`${plural(
                      { count: changedFiles },
                      {
                        one: part`${{ formatted: formatCount(changedFiles) }} file`,
                        other: part`${{ formatted: formatCount(changedFiles) }} files`,
                      },
                    )}`
                  )
                }
                diffStat={
                  seed ? (
                    <PullRequestDiffStat
                      formatCount={formatCount}
                      additions={seed.additions ?? 0}
                      deletions={seed.deletions ?? 0}
                      className="shrink-0 font-mono text-xs"
                    />
                  ) : (
                    <GhostBar className="h-3 w-20" />
                  )
                }
              />
            </div>
          </div>

          <PullRequestDetailTabBar tabs={tabs} value={selectedTab} inert></PullRequestDetailTabBar>
        </div>
      </div>

      <div
        tabIndex={-1}
        data-workspace-focus-default
        className="scrollbar-gutter-both min-h-0 flex-1 overflow-hidden outline-none"
      >
        <div className={cn(WORK_COLUMN_CLASS, "space-y-8 pt-5")}>
          <div>
            <div className="flex min-h-8 items-center gap-2.5">
              <GhostBar className="size-5" />
              <GhostBar className="h-4 w-56" />
            </div>
          </div>
          <WorkFacts>
            <WorkFact label={gt({ context: "pull request filter" })`Review`}>
              <GhostBar className="w-40" />
            </WorkFact>
            <WorkFact label={gt({ context: "git branch of a pull request" })`Branch`}>
              <GhostBar className="w-56" />
            </WorkFact>
            <WorkFact label={gt`Labels`}>
              <GhostBar className="w-24" />
            </WorkFact>
          </WorkFacts>
          <section>
            <h2
              className={cn(
                WORK_SECTION_TITLE_CLASS,
                "flex min-h-10 items-center border-b border-border/60",
              )}
            >
              <T>Description</T>
            </h2>
            <div className="space-y-3 pt-4">
              <GhostBar className="w-full" />
              <GhostBar className="w-11/12" />
              <GhostBar className="w-4/5" />
              <GhostBar className="w-2/3" />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export function PullRequestPeopleGhost({ rows = 4 }: { rows?: number }) {
  const gt = useGT();
  return (
    <div
      role="status"
      aria-label={gt`Loading people`}
      className="motion-safe:animate-skeleton space-y-1 p-1"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex h-7 items-center gap-2 rounded-md px-2">
          <GhostBar className="size-4 rounded-full" />
          <GhostBar className={META_WIDTHS[index % META_WIDTHS.length]} />
        </div>
      ))}
    </div>
  );
}

export function PullRequestTimelineGhost({ rows = 6 }: { rows?: number }) {
  const gt = useGT();
  return (
    <div
      role="status"
      aria-label={gt`Loading timeline`}
      className="motion-safe:animate-skeleton px-4 py-5"
    >
      <div className="relative ml-2 border-l border-border/70 pl-5">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="relative pb-5">
            <GhostBar className="absolute -left-[1.55rem] top-1 size-2 rounded-full" />
            <GhostBar className={cn("h-3.5", TITLE_WIDTHS[index % TITLE_WIDTHS.length])} />
            <GhostBar className="mt-1.5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PullRequestConversationGhost({
  rows = 3,
  terminology,
}: {
  rows?: number;
  terminology: ChangeRequestTerminology;
}) {
  const gt = useGT();
  return (
    <div
      role="status"
      aria-label={gt`Loading ${select(
        { term: changeRequestTermKind(terminology) },
        {
          mr: "merge request",
          cr: "change request",
          other: "pull request",
        },
      )} conversation`}
      className="motion-safe:animate-skeleton space-y-4 py-2"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-start gap-2">
          <GhostBar className="size-5 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <GhostBar className={META_WIDTHS[index % META_WIDTHS.length]} />
            <GhostBar className="w-full" />
            <GhostBar className="w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}
