import { useAtomValue } from "@effect/atom-react";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { sideThreadKindOf, sideThreadOpenIntentOf } from "@t3tools/client-runtime/side-thread";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ThreadContextRecord } from "@t3tools/contracts/composerContext";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { Link, useNavigate } from "@tanstack/react-router";
import { MessagesSquareIcon } from "lucide-react";
import { useGT } from "gt-react";

import { useClientSettings } from "~/hooks/useSettings";
import { useProjectIconFallbacks } from "~/state/projects";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { openSideThread, resolveThreadOpenRoute } from "~/lib/sideChatPane";
import { isMacPlatform } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { buildThreadRouteParams } from "~/threadRoutes";
import { readThreadShell, readThreadSubagent, useProject } from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useEnvironmentQuery } from "~/state/query";
import { environmentThreadShells } from "~/state/threads";
import { referenceDragProps } from "./chat/referenceDrag";
import { SubagentProviderIcon } from "./chat/SubagentProviderIcon";
import { ContextChip, ContextChipLabel } from "./ContextChip";
import { ProjectFavicon } from "./ProjectFavicon";
import { ThreadChipHoverCard } from "./ThreadChipHoverCard";
import { ThreadHoverCardPopup } from "./ThreadHoverCard";
import { Tooltip, TooltipTrigger } from "./ui/tooltip";

const selectShellTitle = (shell: EnvironmentThreadShell | null) =>
  shell === null ? null : shell.title.trim();
const selectShellProjectId = (shell: EnvironmentThreadShell | null) =>
  shell === null ? null : shell.projectId;
const selectSideThreadKind = (shell: EnvironmentThreadShell | null) => sideThreadKindOf(shell);
const isSubagentKind = (kind: ReturnType<typeof sideThreadKindOf>) =>
  kind === "subagent" || kind === "provider-subagent";
const selectSubagentProvider = (shell: EnvironmentThreadShell | null) =>
  shell !== null && isSubagentKind(sideThreadKindOf(shell))
    ? shell.modelSelection.instanceId
    : null;

export function ThreadContextChip(props: {
  record: Pick<ThreadContextRecord, "environmentId" | "threadId" | "title">;
  projectId?: ProjectId | null;
  copyMarkdown?: string;
  /** The thread the chip is shown in; a side chat or subagent opens in its right panel. */
  panelRef?: ScopedThreadRef | null | undefined;
  unreadable?: boolean;
}) {
  const gt = useGT();
  const { environmentId, threadId } = props.record;
  const threadRef = { environmentId, threadId };
  const shellAtom = environmentThreadShells.quietThreadShellAtom(threadRef);
  const shellTitle = useAtomValue(shellAtom, selectShellTitle);
  const shellProjectId = useAtomValue(shellAtom, selectShellProjectId);
  const providerInstanceId = useAtomValue(shellAtom, selectSubagentProvider);
  const kind = useAtomValue(shellAtom, selectSideThreadKind);
  const lookup = useEnvironmentQuery(
    shellTitle === null && props.projectId === undefined
      ? orchestrationEnvironment.threadLinkMetadata({
          environmentId,
          input: { threadIds: [threadId] },
        })
      : null,
  );
  const metadata = lookup.data?.[threadId];
  const projectId = shellProjectId ?? props.projectId ?? metadata?.projectId;
  const project = useProject(projectId ? scopeProjectRef(environmentId, projectId) : null);
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const iconFallbacks = useProjectIconFallbacks(project, groupingSettings);
  const rawTitle = shellTitle || metadata?.title.trim() || props.record.title;
  const isSubagent = isSubagentKind(kind);
  const title = isSubagent ? formatSubagentDisplayTitle(rawTitle) : rawTitle;
  const navigate = useNavigate();
  const view = useOwnerWindow();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ContextChip
            kind="thread"
            {...(props.unreadable ? { state: "invalid" as const } : {})}
            render={
              <Link
                to="/$environmentId/$threadId"
                params={{ environmentId, threadId }}
                onClick={(event) => {
                  if (event.button !== 0 || event.shiftKey || event.altKey) return;
                  const shell = readThreadShell(threadRef);
                  const panelRef = props.panelRef ?? null;
                  // The shell can leave an idle subagent out; the thread it ran for still lists it.
                  const isSideThread =
                    shell !== null
                      ? sideThreadKindOf(shell) !== null
                      : panelRef !== null && readThreadSubagent(panelRef, threadId) !== null;
                  if (!isSideThread) return;
                  const intent = sideThreadOpenIntentOf(event, isMacPlatform(navigator.platform));
                  // With no panel to leave, the modifier keeps opening a link as the browser does.
                  if (panelRef === null && intent === "alternate") return;
                  event.preventDefault();
                  openSideThread({
                    threadRef,
                    panelRef,
                    intent,
                    navigate: (ref) =>
                      void navigate({
                        to: "/$environmentId/$threadId",
                        params: buildThreadRouteParams(
                          intent === "alternate"
                            ? ref
                            : // Without a panel here, a side chat opens as a tab beside its parent.
                              resolveThreadOpenRoute(ref, shell, view !== window),
                        ),
                      }),
                  });
                }}
                // In the composer the chip is text being edited, which the editor drags itself.
                {...(props.copyMarkdown === undefined
                  ? { draggable: false }
                  : referenceDragProps({ type: "thread", ...threadRef, title }))}
              />
            }
            aria-label={gt`Thread, ${{ title }}`}
            data-markdown-copy={props.copyMarkdown}
            className="select-text no-underline"
          >
            {isSubagent ? (
              <SubagentProviderIcon
                environmentId={environmentId}
                providerInstanceId={providerInstanceId}
                className="size-[1em]"
              />
            ) : project && kind === null ? (
              <ProjectFavicon
                project={project}
                fallbackProjects={iconFallbacks}
                className="size-[1em] self-center"
              />
            ) : (
              <MessagesSquareIcon />
            )}
            <ContextChipLabel dir={textDirection(title)}>{title}</ContextChipLabel>
          </ContextChip>
        }
      />
      <ThreadHoverCardPopup side="top">
        <ThreadChipHoverCard
          threadRef={threadRef}
          title={title}
          project={project}
          iconFallbacks={iconFallbacks}
          unreadable={props.unreadable === true}
        />
      </ThreadHoverCardPopup>
    </Tooltip>
  );
}
