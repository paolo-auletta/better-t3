import { Select, T } from "gt-react";
import { TriangleAlertIcon } from "lucide-react";

import { RefreshIcon } from "~/components/ui/refresh-icon";

import { Button } from "../ui/button";
import { WorkListEmpty } from "../workList/WorkListEmpty";
import type { ChangeRequestTermKind } from "./changeRequestTerm";

export function PullRequestActivityUnavailableState({
  error,
  term,
  onRetry,
  compact = false,
}: {
  error: string;
  term: ChangeRequestTermKind;
  onRetry: () => void;
  /** Inside a section, where a full empty state would push the rest away. */
  compact?: boolean;
}) {
  const title = (
    <T>
      Could not load{" "}
      <Select value={term} mr="merge request" cr="change request">
        pull request
      </Select>{" "}
      activity
    </T>
  );
  const retry = (
    <Button size="sm" variant="outline" onClick={onRetry}>
      <RefreshIcon aria-hidden size="sm" />
      <T>Retry</T>
    </Button>
  );
  if (compact) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2">
        <div className="min-w-0 text-xs">
          <p className="font-medium text-foreground">{title}</p>
          <p className="max-w-md text-pretty text-muted-foreground wrap-anywhere">{error}</p>
        </div>
        {retry}
      </div>
    );
  }
  return (
    <WorkListEmpty icon={<TriangleAlertIcon aria-hidden />} title={title} description={error}>
      {retry}
    </WorkListEmpty>
  );
}
