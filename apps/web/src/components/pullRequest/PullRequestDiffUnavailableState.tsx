import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { SourceControlProviderKind } from "@t3tools/contracts/sourceControl";
import { T, useMessages, Var } from "gt-react";
import { ExternalLinkIcon, TriangleAlertIcon } from "lucide-react";

import { useOpenLink } from "~/browser/useOpenLink";
import { getSourceControlPresentationForKind } from "~/sourceControlPresentation";

import { Button } from "../ui/button";
import { WorkListEmpty } from "../workList/WorkListEmpty";
import { RefreshIcon } from "../ui/refresh-icon";
import { changeRequestTermKind } from "./changeRequestTerm";
import { describePullRequestDiffError } from "./pullRequestDiffError";

export function PullRequestDiffUnavailableState({
  error,
  provider,
  url,
  threadRef,
  onRetry,
}: {
  error: string;
  provider: SourceControlProviderKind;
  url: string;
  threadRef: ScopedThreadRef | null;
  onRetry: () => void;
}) {
  const m = useMessages();
  const openLink = useOpenLink(threadRef);
  const { providerName, terminology } = getSourceControlPresentationForKind(provider);
  const { title, description } = describePullRequestDiffError(
    error,
    providerName,
    changeRequestTermKind(terminology),
    m,
  );

  return (
    <div role="status" className="flex min-h-full flex-col items-center justify-center px-4 pb-10">
      <WorkListEmpty
        className="pb-6"
        icon={<TriangleAlertIcon aria-hidden />}
        title={title}
        description={description}
      >
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RefreshIcon />
          <T>Try again</T>
        </Button>
        <Button
          size="sm"
          variant="outline"
          render={<a href={url} target="_blank" rel="noopener noreferrer" />}
          onClick={(event) => {
            event.preventDefault();
            void openLink(url, { event }).catch(console.error);
          }}
        >
          <ExternalLinkIcon aria-hidden />
          <T>
            Open on <Var>{providerName}</Var>
          </T>
        </Button>
      </WorkListEmpty>
      <details className="w-full max-w-lg text-xs text-muted-foreground">
        <summary className="mx-auto w-fit cursor-pointer rounded-sm -outline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <T>Technical details</T>
        </summary>
        <pre className="scrollbar-gutter-both mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/40 p-3 text-left font-mono text-xs">
          {error}
        </pre>
      </details>
    </div>
  );
}
