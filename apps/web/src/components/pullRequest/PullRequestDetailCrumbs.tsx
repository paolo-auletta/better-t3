import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { type M, useMessages, T, useGT, select } from "gt-react";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import type { MouseEvent as ReactMouseEvent } from "react";

import { useOpenLink } from "~/browser/useOpenLink";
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

/** The repository, which opens the pull request on its host. */
export function PullRequestSourceLink({
  detail,
  threadRef,
  openOnHostText,
}: {
  detail: CrumbsPullRequest;
  threadRef: ScopedThreadRef | null;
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
          className="inline-flex min-w-0 cursor-pointer items-center gap-1 rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
          <span dir="ltr" className="truncate">
            {detail.repository.split("/").at(-1)}
          </span>
          <ExternalLinkIcon aria-hidden className="size-3 shrink-0" />
        </button>
      }
      label={openOnHostText}
    />
  );
}
