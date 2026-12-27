import type { PullRequestInvolvement } from "@t3tools/contracts/pullRequest";
import { graphemePrefix } from "@t3tools/shared/graphemes";
import { RefreshIcon } from "~/components/ui/refresh-icon";
import { part, plural, T, useGT, Var } from "gt-react";
import {
  CircleCheckIcon,
  FolderGit2Icon,
  ListFilterIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
} from "lucide-react";

import { openCommandPalette } from "../../commandPaletteBus";
import { Button } from "../ui/button";
import { WorkListEmpty } from "../workList/WorkListEmpty";
import { PullRequestListGhost } from "./PullRequestGhosts";
import { PullRequestGlyph } from "./pullRequestIcons";

function shortQuery(query: string): string {
  return query.length <= 48 ? query : `${graphemePrefix(query, 48).trimEnd()}…`;
}

/** Why no pull request is listed. Each cause has its own words and leads with its own way out. */
export function PullRequestListEmptyState({
  query,
  involvement,
  filtered,
  searching,
  listErrors,
  hasProjects,
  canLoadMore,
  loadingMore,
  refreshing,
  onClearQuery,
  onClearFilters,
  onLoadMore,
  onRefresh,
}: {
  query: string;
  involvement: PullRequestInvolvement;
  filtered: boolean;
  searching: boolean;
  listErrors: ReadonlyArray<{ readonly message: string }>;
  hasProjects: boolean;
  canLoadMore: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  onClearQuery: () => void;
  onClearFilters: () => void;
  onLoadMore: () => void;
  onRefresh: () => void;
}) {
  const gt = useGT();
  const shownQuery = shortQuery(query);
  if (!hasProjects) {
    return (
      <WorkListEmpty
        layout="list"
        icon={<FolderGit2Icon aria-hidden />}
        title={gt`No projects in this workspace`}
        description={gt`Add a project, and the pull requests from its repository appear here.`}
      >
        <Button size="sm" onClick={() => openCommandPalette({ open: "add-project" })}>
          <PlusIcon aria-hidden />
          <T>Add project</T>
        </Button>
      </WorkListEmpty>
    );
  }

  if (searching) {
    return (
      <PullRequestListGhost
        rows={5}
        caption={gt`Searching every host for “${{ query: shownQuery }}”`}
      />
    );
  }

  const loadMoreButton = canLoadMore ? (
    <Button size="sm" variant="outline" disabled={loadingMore} onClick={onLoadMore}>
      {loadingMore ? gt`Loading...` : gt`Load more pull requests`}
    </Button>
  ) : null;
  const refreshButton = (
    <Button size="sm" variant="outline" disabled={refreshing} onClick={onRefresh}>
      <RefreshIcon size="sm" refreshing={refreshing} />
      {refreshing ? gt`Checking...` : gt`Check again`}
    </Button>
  );
  const clearFiltersButton = filtered ? (
    <Button size="sm" variant="outline" onClick={onClearFilters}>
      <T>Clear filters</T>
    </Button>
  ) : null;

  const listError = listErrors[0];
  if (listError !== undefined) {
    const otherErrorCount = listErrors.length - 1;
    return (
      <WorkListEmpty
        layout="list"
        icon={<TriangleAlertIcon aria-hidden />}
        title={
          query.length > 0 ? (
            <T>
              Could not finish searching for “<Var>{shownQuery}</Var>”
            </T>
          ) : (
            gt`Could not load pull requests`
          )
        }
        description={
          otherErrorCount === 0
            ? listError.message
            : gt`${{ error: listError.message }} ${plural(
                { count: otherErrorCount },
                {
                  one: part`${{ count: otherErrorCount }} more project could not be searched.`,
                  other: part`${{ count: otherErrorCount }} more projects could not be searched.`,
                },
              )}`
        }
      >
        {refreshButton}
        {loadMoreButton}
      </WorkListEmpty>
    );
  }

  if (query.length > 0) {
    return (
      <WorkListEmpty
        layout="list"
        icon={<SearchIcon aria-hidden />}
        title={
          <T>
            Nothing matches “<Var>{shownQuery}</Var>”
          </T>
        }
        description={
          canLoadMore
            ? gt`Only the newest pull requests were searched. Load more, or try fewer words.`
            : gt`Try fewer words, or search by number, author or branch.`
        }
      >
        <Button size="sm" variant="outline" onClick={onClearQuery}>
          <T>Clear search</T>
        </Button>
        {clearFiltersButton}
        {loadMoreButton}
      </WorkListEmpty>
    );
  }

  if (filtered) {
    return (
      <WorkListEmpty
        layout="list"
        icon={<ListFilterIcon aria-hidden />}
        title={gt`Nothing under these filters`}
        description={gt`No pull request fits all of them.`}
      >
        {clearFiltersButton}
        {loadMoreButton}
      </WorkListEmpty>
    );
  }

  if (involvement === "reviewing") {
    return (
      <WorkListEmpty
        layout="list"
        icon={<CircleCheckIcon aria-hidden />}
        title={gt`Nothing to review`}
        description={gt`Pull requests that ask for your review appear here.`}
      >
        {loadMoreButton ?? refreshButton}
      </WorkListEmpty>
    );
  }

  return (
    <WorkListEmpty
      layout="list"
      icon={<PullRequestGlyph.pullRequest aria-hidden />}
      title={gt`No open pull requests`}
      description={
        involvement === "authored"
          ? gt`Pull requests you open appear here, sorted by what they need next.`
          : gt`Pull requests from every project in this workspace appear here.`
      }
    >
      {loadMoreButton ?? refreshButton}
    </WorkListEmpty>
  );
}
