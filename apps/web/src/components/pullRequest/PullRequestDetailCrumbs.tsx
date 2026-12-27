import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { type M, useMessages, T, useGT, select } from "gt-react";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import type { MouseEvent as ReactMouseEvent } from "react";

import { useOpenLink } from "~/browser/useOpenLink";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { openOnHostLabel, showPullRequestLinkContextMenu } from "./pullRequestLinkContextMenu";

import { changeRequestTermKind } from "./changeRequestTerm";

interface CrumbsPullRequest {
  readonly url: string;
  readonly provider: string;
  readonly number: number;
  readonly repository: string;
  readonly title: string;
}

const openNumberContextMenu = (event: ReactMouseEvent, detail: CrumbsPullRequest, m: M): void => {
  event.preventDefault();
  event.stopPropagation();
  void showPullRequestLinkContextMenu({
    url: detail.url,
    openLabel: openOnHostLabel(sourceControlClients.get(detail.provider), m),
    position: { x: event.clientX, y: event.clientY },
    source: contextMenuSourceOf(event),
  });
};

export function PullRequestBackButton({ onBack }: { onBack: () => void }) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <Button
          size="icon-sm"
          variant="ghost-muted"
          onClick={onBack}
          className="-ml-2"
          aria-label={gt`Back to this thread's pull requests`}
        >
          <ArrowLeftIcon aria-hidden className="size-3.5" />
        </Button>
      }
      label={
        <>
          <T>Back to pull requests</T>
        </>
      }
    />
  );
}

function NumberLink({
  detail,
  threadRef,
  toneClassName,
  openOnHostText,
}: {
  detail: CrumbsPullRequest;
  threadRef: ScopedThreadRef | null;
  toneClassName: string;
  openOnHostText: string;
}) {
  const m = useMessages();
  const gt = useGT();
  const openLink = useOpenLink(threadRef);
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          onClick={(event) => void openLink(detail.url, { event }).catch(console.error)}
          onAuxClick={(event) => {
            if (event.button === 1) void openLink(detail.url, { event }).catch(console.error);
          }}
          onContextMenu={(event) => openNumberContextMenu(event, detail, m)}
          className={cn(
            "inline-flex shrink-0 cursor-pointer items-center gap-0.5 font-medium underline-offset-2 hover:underline",
            toneClassName,
          )}
          aria-label={gt`Open ${select(
            {
              term: changeRequestTermKind(sourceControlClients.get(detail.provider).changeRequest),
            },
            {
              mr: "merge request",
              cr: "change request",
              other: "pull request",
            },
          )} #${{ number: detail.number }} on host`}
        >
          #{detail.number}
          <ExternalLinkIcon aria-hidden className="size-2.5" />
        </button>
      }
      label={openOnHostText}
    />
  );
}

/** The repository and number above the title. */
export function PullRequestDetailCrumbs({
  detail,
  threadRef,
  toneClassName,
  repositoryUrl,
  openOnHostText,
  onBack,
}: {
  detail: CrumbsPullRequest | null;
  threadRef: ScopedThreadRef | null;
  toneClassName: string | null;
  repositoryUrl: string | null;
  openOnHostText: string;
  onBack: (() => void) | undefined;
}) {
  const gt = useGT();
  const openLink = useOpenLink(threadRef);
  const ready = detail !== null && toneClassName !== null;
  return (
    <div className="grid h-11 min-w-0 pl-4 @xl/work-detail:pl-6 items-center overflow-hidden">
      <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        {ready ? (
          <>
            {onBack ? <PullRequestBackButton onBack={onBack} /> : null}
            <SharedTooltipTrigger
              render={
                repositoryUrl ? (
                  <button
                    type="button"
                    onClick={(event) =>
                      void openLink(repositoryUrl, { event }).catch(console.error)
                    }
                    onAuxClick={(event) => {
                      if (event.button === 1)
                        void openLink(repositoryUrl, { event }).catch(console.error);
                    }}
                    className="min-w-0 cursor-pointer truncate text-left font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    {detail.repository}
                  </button>
                ) : (
                  <span className="min-w-0 truncate font-medium text-muted-foreground">
                    {detail.repository}
                  </span>
                )
              }
              label={
                repositoryUrl
                  ? gt`Open ${{ repository: detail.repository }} repository`
                  : detail.repository
              }
            />
            <NumberLink
              detail={detail}
              threadRef={threadRef}
              toneClassName={toneClassName}
              openOnHostText={openOnHostText}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
