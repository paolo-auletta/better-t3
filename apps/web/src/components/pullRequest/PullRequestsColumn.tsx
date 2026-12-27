import { T, useGT } from "gt-react";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";

import { isElectron } from "~/env";
import { cn } from "~/lib/utils";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useWorkListKeys } from "../workList/useWorkListKeys";
import { isPullRequestSearchShortcut } from "./pullRequestList.logic";

const FIND_BLOCKER_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [aria-modal="true"], dialog[open], [data-keybinding-capture]';

export function PullRequestsColumn({
  toolbar,
  rightPanelControl,
  titlebarControls,
  rightPanelOpen,
  maximizedAway,
  listBody,
  scrollRef,
}: {
  toolbar: ReactNode;
  rightPanelControl: ReactNode;
  titlebarControls: ReactNode;
  rightPanelOpen: boolean;
  maximizedAway: boolean;
  listBody: ReactNode;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const gt = useGT();
  const contentArea = workspaceAreaProps("pull-requests", 1, gt`Pull requests`);
  const columnRef = useRef<HTMLDivElement | null>(null);
  useWorkListKeys(columnRef);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window keydown listener focuses the search input on Cmd/Ctrl+F
  useEffect(() => {
    if (maximizedAway) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!isPullRequestSearchShortcut(event)) return;
      if (event.target instanceof Element && event.target.closest(FIND_BLOCKER_SELECTOR)) return;
      event.preventDefault();
      const input = toolbarRef.current?.querySelector("input");
      input?.focus();
      input?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [maximizedAway]);

  return (
    <div
      {...contentArea}
      inert={maximizedAway}
      ref={columnRef}
      className={cn(
        "@container/work-list flex min-h-0 min-w-0 flex-col overflow-x-hidden bg-background outline-none",
        maximizedAway ? "w-0 flex-none" : "flex-1",
      )}
    >
      <WorkspacePageHeader
        electron={isElectron}
        reserveNativeControls={!rightPanelOpen}
        className="relative bg-background"
      >
        {titlebarControls}
        <WorkspaceBreadcrumb ariaLabel={gt`Pull requests breadcrumb`}>
          <WorkspaceBreadcrumbItem current>
            <h1 className="truncate">
              <T>Pull requests</T>
            </h1>
          </WorkspaceBreadcrumbItem>
        </WorkspaceBreadcrumb>
        <div className="min-w-0 flex-1" />
        {rightPanelControl}
      </WorkspacePageHeader>

      <div ref={toolbarRef} className="scrollbar-gutter-both shrink-0 overflow-hidden">
        <WorkspacePageContainer width="full" className="pt-4 pb-1">
          {toolbar}
        </WorkspacePageContainer>
      </div>
      <div
        ref={scrollRef}
        tabIndex={-1}
        data-workspace-focus-default
        className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto outline-none"
      >
        <WorkspacePageContainer width="full" className="min-h-full gap-4 pt-4">
          {listBody}
        </WorkspacePageContainer>
      </div>
    </div>
  );
}
