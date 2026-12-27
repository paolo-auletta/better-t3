import type { PullRequestVerdict } from "@t3tools/client-runtime/pull-request-verdict";
import type { PullRequestCheck, PullRequestDetailView } from "@t3tools/contracts/pullRequest";
import { part, plural, T, useGT, useMessages } from "gt-react";
import { HammerIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { RelativeTime } from "~/components/RelativeTime";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { WorkFold } from "../workList/WorkPage";
import { groupPullRequestChecks, type PullRequestFinding } from "./pullRequestDetail.logic";
import {
  PullRequestCheckStatusIcon,
  pullRequestCheckStatusLabel,
  summarizePullRequestChecks,
} from "./pullRequestPresentation";
import { PULL_REQUEST_VERDICTS } from "./pullRequestVerdictPresentation";

/** Headlines that are about the checks, so the rows under them need no summary. */
const CHECK_HEADLINES: ReadonlySet<PullRequestVerdict> = new Set([
  "failing",
  "running",
  "awaiting-action",
  "passing",
]);

const failed = (check: PullRequestCheck) =>
  check.status === "failure" || check.status === "cancelled";

function Headline({
  verdict,
  detail,
}: {
  verdict: PullRequestVerdict;
  detail: PullRequestDetailView;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const total = detail.checks.length;
  switch (verdict) {
    case "merged":
      return gt`Merged into ${{ branch: detail.baseBranch }}`;
    case "closed":
      return gt`Closed without merging`;
    case "conflicts":
      return gt`Conflicts with ${{ branch: detail.baseBranch }}`;
    case "failing": {
      const count = detail.checks.filter(failed).length;
      return count === 0
        ? resolve(PULL_REQUEST_VERDICTS.failing.words)
        : gt`${plural(
            { count },
            {
              one: part`${{ count }} of ${{ total }} checks is failing`,
              other: part`${{ count }} of ${{ total }} checks are failing`,
            },
          )}`;
    }
    case "running": {
      const count = detail.checks.filter((check) => check.status === "pending").length;
      return count === 0
        ? resolve(PULL_REQUEST_VERDICTS.running.words)
        : gt`${plural(
            { count },
            {
              one: part`${{ count }} of ${{ total }} checks is still running`,
              other: part`${{ count }} of ${{ total }} checks are still running`,
            },
          )}`;
    }
    case "awaiting-action":
      return summarizePullRequestChecks(detail.checks, resolve);
    case "changes-requested":
      return gt`A reviewer asked for changes`;
    case "draft":
      return gt`Still a draft`;
    case "open-threads":
      return gt`Conversations have to be resolved first`;
    case "your-review":
      return gt`Waiting for your review`;
    case "awaiting-review":
      return gt`Waiting for a review`;
    case "ready":
      return gt`Ready to merge`;
    case "passing":
      return gt`All checks passed`;
    case "open":
      return gt`Open, with no checks reported`;
  }
}

function CheckRow({
  check,
  onOpen,
  fixLabel,
  fixDisabled,
  onFix,
}: {
  check: PullRequestCheck;
  onOpen: (url: string) => void;
  fixLabel: string;
  fixDisabled: boolean;
  onFix: (() => void) | null;
}) {
  const resolve = useMessages();
  return (
    <li className="flex min-h-10 items-center gap-3">
      <button
        type="button"
        disabled={!check.url}
        onClick={() => check.url && onOpen(check.url)}
        className="group/check flex min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-sm text-left text-sm outline-none enabled:cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex size-4 shrink-0 items-center justify-center">
          <PullRequestCheckStatusIcon status={check.status} />
        </span>
        <span
          dir="auto"
          className="min-w-0 flex-1 truncate underline-offset-4 group-enabled/check:group-hover/check:underline"
        >
          {check.name}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {pullRequestCheckStatusLabel(check, resolve)}
        </span>
      </button>
      {onFix ? (
        <Button size="xs" variant="outline" disabled={fixDisabled} onClick={onFix}>
          <HammerIcon aria-hidden />
          {fixLabel}
        </Button>
      ) : null}
    </li>
  );
}

/**
 * What the pull request waits on, and the checks behind it: what needs a look is listed, what
 * passed folds into one line.
 */
export function PullRequestVerdictBlock({
  verdict,
  detail,
  checksStale,
  revealed,
  fixLabel,
  fixPending,
  fixingCheck,
  onFixFinding,
  onOpenCheck,
  onRefreshChecks,
  children,
}: {
  verdict: PullRequestVerdict;
  detail: PullRequestDetailView;
  checksStale: boolean;
  /** Set by a link to the checks, which shows every one of them. */
  revealed: boolean;
  fixLabel: string;
  fixPending: boolean;
  fixingCheck: (check: PullRequestCheck) => boolean;
  onFixFinding?: ((finding: PullRequestFinding) => void) | undefined;
  onOpenCheck: (url: string) => void;
  onRefreshChecks: () => void;
  children?: ReactNode;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const [toggled, setToggled] = useState<boolean | null>(null);
  const showsRest = toggled ?? revealed;
  const { Icon, tone } = PULL_REQUEST_VERDICTS[verdict];
  const { attention, running, completed } = groupPullRequestChecks(detail.checks);
  const open = detail.state === "open";
  // A workflow waiting to be approved is one fact, however many of them there are.
  const listed = open
    ? [...attention.filter((check) => check.status !== "action-required"), ...running]
    : [];
  const rest = open
    ? [...attention.filter((check) => check.status === "action-required"), ...completed]
    : detail.checks;
  const ended = detail.mergedAt ?? detail.closedAt;
  const row = (check: PullRequestCheck, index: number) => (
    <CheckRow
      key={`${index}:${check.name}`}
      check={check}
      onOpen={onOpenCheck}
      fixLabel={fixingCheck(check) ? gt`Preparing...` : fixLabel}
      fixDisabled={fixPending}
      onFix={
        onFixFinding && open && failed(check) ? () => onFixFinding({ kind: "check", check }) : null
      }
    />
  );
  return (
    <section
      aria-label={gt({ context: "CI checks section" })`Checks`}
      data-pull-request-summary-section="checks"
    >
      <div className="flex min-h-8 items-center gap-2.5">
        <span className="flex size-4 shrink-0 items-center justify-center">
          <Icon aria-hidden className={cn("size-4", tone)} />
        </span>
        <h2 className="min-w-0 flex-1 text-pretty text-base font-semibold tracking-tight">
          <Headline verdict={verdict} detail={detail} />
          {!open && ended ? (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              <RelativeTime timestamp={ended} />
            </span>
          ) : null}
        </h2>
        {children}
      </div>
      {checksStale ? (
        <div className="mt-2 flex items-center gap-3 text-sm text-muted-foreground">
          <T>Check details are out of date.</T>
          <Button size="xs" variant="outline" onClick={onRefreshChecks}>
            <T context="verb, button">Refresh</T>
          </Button>
        </div>
      ) : detail.checks.length > 0 ? (
        <>
          {open && !CHECK_HEADLINES.has(verdict) ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {summarizePullRequestChecks(detail.checks, resolve)}
            </p>
          ) : null}
          <ul className="mt-2 divide-y divide-border/50">{listed.map(row)}</ul>
          {rest.length > 0 ? (
            <div className={cn(listed.length > 0 && "border-t border-border/50")}>
              <WorkFold open={showsRest} onToggle={() => setToggled(!showsRest)}>
                {listed.length === 0
                  ? gt`${plural(
                      { count: rest.length },
                      {
                        one: part`${{ count: rest.length }} check`,
                        other: part`${{ count: rest.length }} checks`,
                      },
                    )}`
                  : gt`${plural(
                      { count: rest.length },
                      {
                        one: part`${{ count: rest.length }} other check`,
                        other: part`${{ count: rest.length }} other checks`,
                      },
                    )}`}
              </WorkFold>
              {showsRest ? (
                <ul className="divide-y divide-border/50 pb-1">{rest.map(row)}</ul>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
