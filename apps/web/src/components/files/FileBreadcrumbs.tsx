import { RefreshIcon } from "~/components/ui/refresh-icon";
import { Spinner } from "~/components/ui/spinner";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { projectEntryPath, projectPanelPath } from "@t3tools/client-runtime/project-entry-path";
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { T, useGT, useMessages, Var } from "gt-react";
import { type MouseEvent, type ReactNode, useState } from "react";

import { PierreEntryIcon } from "~/components/chat/PierreEntryIcon";
import {
  Menu,
  MenuGroup,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { contextMenuSourceOf, openContextMenuFromKeyboard } from "~/contextMenuSource";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { useTheme } from "~/hooks/useTheme";
import { readLocalApi } from "~/localApi";
import { toastManager } from "~/components/ui/toast";
import { cn } from "~/lib/utils";
import { isHostPath } from "@t3tools/shared/path";

import {
  breadcrumbPathOf,
  type FileBreadcrumb,
  fileBreadcrumbChildren,
  fileBreadcrumbParent,
  fileBreadcrumbs,
  isListableHostFolder,
} from "./filePath";
import { useProjectEntriesQuery } from "./projectFilesQueryState";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { TooltipPath } from "~/components/ui/tooltip";

interface FileBreadcrumbsProps {
  readonly cwd: string;
  readonly environmentId: EnvironmentId;
  /** Navigates to a folder; an empty path is the workspace root. */
  readonly onNavigateFolder: (relativePath: string) => void;
  readonly onOpenFile: (relativePath: string) => void;
  readonly projectName: string;
  /** Current path; an empty path is the workspace root. */
  readonly relativePath: string;
  /** Deepest visible path, including descendants retained after navigating up. */
  readonly trail: string;
  readonly workspaceMutationId: string | null;
  /** Copy path for the current crumb's context menu. */
  readonly currentAbsolutePath?: string | null;
  /** Copy contents for the current crumb's context menu. */
  readonly onCopyContents?: (() => void) | null;
  /** Add to chat for the current crumb's context menu. */
  readonly onAddToChat?: (() => void) | undefined;
}

export interface CurrentFileMenuProps {
  readonly copyPath: string | null;
  readonly onCopyContents: (() => void) | null;
  /** Defaults to "Copy contents". */
  readonly copyContentsLabel?: string;
  readonly onAddToChat?: (() => void) | undefined;
  readonly className?: string;
  readonly children: ReactNode;
}

/** The current file's name, whose context menu (also Shift+F10) copies it or adds it to the chat. */
export function CurrentFileMenu(props: CurrentFileMenuProps) {
  const gt = useGT();
  const messages = useMessages();
  const { copyPath, onCopyContents, onAddToChat } = props;
  if (copyPath === null && onCopyContents === null && !onAddToChat) {
    return (
      <span aria-current="page" className={props.className}>
        {props.children}
      </span>
    );
  }
  const show = async (position: { x: number; y: number }, source: "mouse" | "keyboard") => {
    const api = readLocalApi();
    if (!api) return;
    const clicked = await api.contextMenu.show(
      [
        ...(copyPath === null ? [] : [{ id: "copy-path" as const, label: gt`Copy path` }]),
        ...(onCopyContents === null
          ? []
          : [
              {
                id: "copy-contents" as const,
                label: props.copyContentsLabel ?? gt`Copy contents`,
              },
            ]),
        ...(onAddToChat ? [{ id: "add-to-chat" as const, label: gt`Add to chat` }] : []),
      ],
      position,
      source,
    );
    if (clicked === "copy-contents") onCopyContents?.();
    if (clicked === "add-to-chat") onAddToChat?.();
    if (clicked !== "copy-path" || copyPath === null) return;
    try {
      await writeTextToClipboard(copyPath);
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Failed to copy path`,
        description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
      });
    }
  };
  const open = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const source = contextMenuSourceOf(event);
    const bounds = event.currentTarget.getBoundingClientRect();
    void show(
      source === "keyboard" || event.type === "click"
        ? { x: bounds.left, y: bounds.bottom }
        : { x: event.clientX, y: event.clientY },
      source,
    );
  };
  return (
    <button
      type="button"
      aria-current="page"
      aria-haspopup="menu"
      data-current-file-menu
      className={cn(
        "relative block cursor-pointer rounded-sm text-left outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.className,
      )}
      onClick={open}
      onContextMenu={open}
      onKeyDown={openContextMenuFromKeyboard}
    >
      {props.children}
    </button>
  );
}

function pathLabel(path: string, projectName: string): string {
  return path.slice(path.lastIndexOf("/") + 1) || projectName;
}

function BreadcrumbLabel(props: {
  readonly current?: boolean;
  readonly dir: "ltr" | "auto";
  readonly label: string;
  readonly pathLabel: string;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <span
          dir={props.dir}
          className={cn(
            "block max-w-40 truncate rounded-sm px-0.5",
            props.current ? "font-medium text-foreground" : "text-muted-foreground",
          )}
        />
      }
      label={<TooltipPath>{props.pathLabel}</TooltipPath>}
    >
      {props.label}
    </SharedTooltipTrigger>
  );
}

function BreadcrumbMenuContent(props: {
  readonly cwd: string;
  readonly currentFilePath: string;
  readonly directoryPath: string;
  readonly environmentId: EnvironmentId;
  readonly onDirectoryChange: (path: string) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onOpenFile: (path: string) => void;
  readonly projectName: string;
  readonly rootPath: string;
  readonly workspaceMutationId: string | null;
}) {
  const messages = useMessages();
  const entriesQuery = useProjectEntriesQuery(
    props.environmentId,
    props.cwd,
    props.directoryPath,
    props.workspaceMutationId,
    messages,
  );
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const entries = entriesQuery.data?.entries ?? [];
  const entriesTruncated = entriesQuery.data?.truncated ?? false;
  const children = fileBreadcrumbChildren(entries, props.directoryPath);
  const directoryAvailable = entriesQuery.data !== null;
  const parentPath = fileBreadcrumbParent(props.directoryPath);
  const canGoBack =
    props.directoryPath !== props.rootPath &&
    parentPath !== null &&
    (props.rootPath === "" ||
      parentPath === props.rootPath ||
      parentPath.startsWith(`${props.rootPath}/`));

  return (
    <MenuPopup
      align="start"
      side="bottom"
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" || !canGoBack || parentPath === null) return;
        event.preventDefault();
        event.stopPropagation();
        props.onDirectoryChange(parentPath);
      }}
    >
      {canGoBack && parentPath !== null ? (
        <>
          <MenuItem closeOnClick={false} onClick={() => props.onDirectoryChange(parentPath)}>
            <ArrowLeftIcon />
            <span className="truncate">
              <T>
                Back to <Var>{pathLabel(parentPath, props.projectName)}</Var>
              </T>
            </span>
          </MenuItem>
          <MenuSeparator />
        </>
      ) : null}
      <MenuGroup key={props.directoryPath}>
        {entriesQuery.isPending && entriesQuery.data === null ? (
          <MenuItem disabled>
            <Spinner />
            <T>Loading folder…</T>
          </MenuItem>
        ) : entriesQuery.error && entriesQuery.data === null ? (
          <MenuItem closeOnClick={false} onClick={entriesQuery.refresh}>
            <RefreshIcon refreshing={entriesQuery.isPending} />
            <span className="min-w-0 flex-1 truncate">
              <T>Retry loading folder</T>
            </span>
          </MenuItem>
        ) : !directoryAvailable && !entriesTruncated ? (
          <MenuItem disabled>
            <T>This folder is no longer available.</T>
          </MenuItem>
        ) : children.length === 0 ? (
          <MenuItem disabled>
            {entriesTruncated
              ? gt`No entries from this folder are available in the partial workspace index.`
              : gt`This folder is empty.`}
          </MenuItem>
        ) : (
          <MenuRadioGroup
            value={props.currentFilePath}
            onValueChange={(path) => {
              props.onOpenChange(false);
              props.onOpenFile(projectPanelPath(path));
            }}
          >
            {children.map((entry) => {
              const isCurrentFile = entry.kind === "file" && entry.path === props.currentFilePath;
              const row = (
                <>
                  <PierreEntryIcon pathValue={entry.path} kind={entry.kind} theme={resolvedTheme} />
                  <SharedTooltipTrigger
                    render={
                      <span
                        dir="ltr"
                        className={cn(
                          "min-w-0 flex-1 truncate",
                          entry.ignored && "text-muted-foreground",
                        )}
                      />
                    }
                    label={<TooltipPath>{entry.path}</TooltipPath>}
                    side="right"
                  >
                    {entry.label}
                  </SharedTooltipTrigger>
                </>
              );
              return entry.kind === "directory" ? (
                <MenuItem
                  key={entry.path}
                  closeOnClick={false}
                  onClick={() => props.onDirectoryChange(entry.path)}
                >
                  {row}
                  <ChevronRightIcon />
                </MenuItem>
              ) : (
                <MenuRadioItem
                  key={entry.path}
                  value={entry.path}
                  closeOnClick
                  aria-current={isCurrentFile ? "page" : undefined}
                >
                  <span className="flex min-w-0 items-center gap-2">{row}</span>
                </MenuRadioItem>
              );
            })}
          </MenuRadioGroup>
        )}
      </MenuGroup>
      {entriesQuery.error && entriesQuery.data !== null ? (
        <>
          <MenuSeparator />
          <MenuItem closeOnClick={false} onClick={entriesQuery.refresh}>
            <RefreshIcon refreshing={entriesQuery.isPending} />
            <T>Refresh failed. Retry</T>
          </MenuItem>
        </>
      ) : null}
      {entriesTruncated ? (
        <>
          <MenuSeparator />
          <MenuItem disabled>
            <T>Some workspace entries are not shown.</T>
          </MenuItem>
        </>
      ) : null}
    </MenuPopup>
  );
}

function FolderContentsMenu(props: FileBreadcrumbsProps & { readonly crumb: FileBreadcrumb }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const rootPath = projectEntryPath(props.crumb.path);
  const [directoryPath, setDirectoryPath] = useState(rootPath);
  const [shownFor, setShownFor] = useState({
    crumbPath: props.crumb.path,
    relativePath: props.relativePath,
  });
  if (shownFor.crumbPath !== props.crumb.path || shownFor.relativePath !== props.relativePath) {
    setShownFor({ crumbPath: props.crumb.path, relativePath: props.relativePath });
    setOpen(false);
    setDirectoryPath(rootPath);
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) setDirectoryPath(rootPath);
  };

  return (
    <Menu open={open} onOpenChange={handleOpenChange}>
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={gt`Browse ${{ folder: props.crumb.label }}`}
            className="relative mx-0.5 flex h-5 w-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground/60 outline-none pointer-coarse:after:absolute pointer-coarse:after:-inset-3 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-accent data-popup-open:text-foreground"
          />
        }
      >
        <ChevronRightIcon className="size-3.5" />
      </MenuTrigger>
      {open ? (
        <BreadcrumbMenuContent
          cwd={props.cwd}
          currentFilePath={projectEntryPath(props.relativePath)}
          directoryPath={directoryPath}
          environmentId={props.environmentId}
          onDirectoryChange={setDirectoryPath}
          onOpenChange={handleOpenChange}
          onOpenFile={props.onOpenFile}
          projectName={props.projectName}
          rootPath={rootPath}
          workspaceMutationId={props.workspaceMutationId}
        />
      ) : null}
    </Menu>
  );
}

function FolderBreadcrumb(props: {
  readonly crumb: FileBreadcrumb;
  /** Whether this crumb is below the current folder. */
  readonly descendant: boolean;
  readonly onNavigate: (path: string) => void;
  readonly projectName: string;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          onClick={() => props.onNavigate(props.crumb.path)}
          className={cn(
            "relative block max-w-40 cursor-pointer rounded-sm px-0.5 text-left outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            props.descendant ? "text-muted-foreground/70" : "text-muted-foreground",
          )}
        />
      }
      label={props.crumb.path ? <TooltipPath>{props.crumb.path}</TooltipPath> : props.projectName}
    >
      <span dir={props.crumb.path ? "ltr" : "auto"} className="block truncate">
        {props.crumb.label}
      </span>
    </SharedTooltipTrigger>
  );
}

/** Host paths outside the workspace omit contents menus; the browser already lists their destination. */
export function FileBreadcrumbs(props: FileBreadcrumbsProps) {
  const hostPath = isHostPath(props.relativePath);
  const breadcrumbs = fileBreadcrumbs(props.projectName, props.trail);
  const currentPath = breadcrumbPathOf(props.relativePath);
  const currentIndex = breadcrumbs.findIndex((crumb) => crumb.path === currentPath);
  const gt = useGT();

  return (
    <nav aria-label={gt`File path`} className="flex h-full">
      <ol className="flex items-center">
        {breadcrumbs.map((crumb, index) => {
          const current = index === currentIndex;
          return (
            <li
              key={crumb.path || "project"}
              className="flex min-w-0 shrink-0 items-center"
              data-file-crumb
              data-current-file-crumb={current}
            >
              {current ? (
                <CurrentFileMenu
                  copyPath={props.currentAbsolutePath ?? null}
                  onCopyContents={props.onCopyContents ?? null}
                  onAddToChat={props.onAddToChat}
                >
                  <BreadcrumbLabel
                    current
                    dir={crumb.path ? "ltr" : "auto"}
                    label={crumb.label}
                    pathLabel={crumb.path || props.projectName}
                  />
                </CurrentFileMenu>
              ) : hostPath && !isListableHostFolder(crumb.path) ? (
                <BreadcrumbLabel dir="ltr" label={crumb.label} pathLabel={crumb.path} />
              ) : (
                <FolderBreadcrumb
                  crumb={crumb}
                  descendant={index > currentIndex}
                  onNavigate={props.onNavigateFolder}
                  projectName={props.projectName}
                />
              )}
              {index === breadcrumbs.length - 1 ? null : hostPath ? (
                <ChevronRightIcon
                  aria-hidden
                  className="mx-1 size-3.5 shrink-0 text-muted-foreground/60"
                />
              ) : (
                <FolderContentsMenu {...props} crumb={crumb} />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
