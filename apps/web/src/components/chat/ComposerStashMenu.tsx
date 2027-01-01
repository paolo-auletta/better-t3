import { useAtomValue } from "@effect/atom-react";
import { composerModelMentionsToPlainText } from "@t3tools/client-runtime/composer-model-mentions";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { foldSearchText } from "@t3tools/shared/path";
import { graphemePrefix } from "@t3tools/shared/graphemes";
import { mSource, msg, T, useGT, useMessages, Var, plural, part } from "gt-react";
import { BookmarkIcon, FileIcon, SearchIcon } from "lucide-react";
import { memo, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { assistantCitationsToPlainText } from "@t3tools/shared/assistantCitations";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { composerFileLinksToPlainText } from "@t3tools/shared/composerInlineTokens";

import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { Input } from "../ui/input";
import { KbdShortcut } from "../ui/kbd";
import { stashSurface } from "./ComposerSurface";
import { RelativeTime } from "../RelativeTime";
import type { MessageResolver } from "~/i18n/messages";
import { isElementOfAnyWindow, useOwnerWindow } from "~/lib/ownerWindow";
import { cn } from "~/lib/utils";
import { markdownProseDirection, type TextDirection } from "~/textDirection";
import { type PromptStashEntry } from "../../promptStashStore";
import { isStashCloseKey } from "./composerEventScope";
import { ComposerBanner } from "./ComposerBanner";
import { modelMentionKey, modelMentionKeysAtom } from "./ModelMentionChip";

const SNIPPET_MAX_CHARS = 160;
const COMPOSER_TEXTBOX_SELECTOR = 'textarea, [role="textbox"]';
const NO_MODEL_KEYS: ReadonlySet<string> = new Set();

// The drawer portals out of its composer, so DOM ancestry cannot name the form it serves.
const drawerForms = new WeakMap<Element, RefObject<HTMLFormElement | null>>();

/** Whether an open stash drawer closes on Escape pressed at this target. */
export function stashDrawerTakesEscape(drawer: Element, target: Element) {
  return (
    target === target.ownerDocument.body ||
    !!target.closest('[data-prompt-stash-badge="true"]') ||
    drawer.contains(target) ||
    !!drawerForms.get(drawer)?.current?.contains(target)
  );
}

// A stash action can close the menu before the held key stops repeating.
function suppressHeldKey(key: "Backspace" | "Enter", composerForm: HTMLFormElement | null) {
  const view = composerForm?.ownerDocument.defaultView;
  if (!view || !composerForm) return;
  const heldKey = new AbortController();
  const capture = { capture: true, signal: heldKey.signal };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== key) return;
    // A fresh press also clears the listener if the browser missed the keyup.
    if (event.type === "keyup" || !event.repeat) {
      heldKey.abort();
      return;
    }
    if (!isElementOfAnyWindow(event.target) || !composerForm.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  view.addEventListener("keydown", onKey, capture);
  view.addEventListener("keyup", onKey, capture);
  view.addEventListener("blur", () => heldKey.abort(), { signal: heldKey.signal });
}

function missingImageCount(entry: PromptStashEntry): number {
  return entry.droppedImageNames.length + (entry.unreadableImageNames?.length ?? 0);
}

/**
 * The row shows a flattened prompt, but its direction is read before the line breaks go:
 * a tilde fence is only a fence at the start of a line.
 */
export function stashEntrySnippet(
  entry: PromptStashEntry,
  resolve: MessageResolver = mSource,
  modelKeys: ReadonlySet<string> = NO_MODEL_KEYS,
): { readonly text: string; readonly direction: TextDirection | undefined } {
  // Only a model the composer draws as a chip reads as its slug, as in the thread's title.
  const lines = assistantCitationsToPlainText(
    composerModelMentionsToPlainText(
      composerFileLinksToPlainText(
        replaceComposerContextReferences(entry.prompt, (reference) => reference.label),
      ),
      (_source, { instanceId, model }) =>
        modelKeys.has(modelMentionKey(instanceId, model)) ? model : undefined,
    ),
  )
    .trim()
    .replace(/\s+/g, (space) => (/[\r\n]/.test(space) ? "\n" : " "));
  if (lines.length > 0) {
    const trimmed = lines.replaceAll("\n", " ");
    if (trimmed.length <= SNIPPET_MAX_CHARS) {
      return { text: trimmed, direction: markdownProseDirection(lines, { flatten: true }) };
    }
    const end = graphemePrefix(trimmed, SNIPPET_MAX_CHARS).length;
    return {
      text: `${trimmed.slice(0, end).trimEnd()}…`,
      direction: markdownProseDirection(lines.slice(0, end), { flatten: true }),
    };
  }
  const text = stashAttachmentSummary(entry, resolve);
  return { text, direction: markdownProseDirection(text) };
}

function stashAttachmentSummary(entry: PromptStashEntry, resolve: MessageResolver): string {
  const imageCount =
    entry.attachments.length + missingImageCount(entry) + (entry.pendingImageCount ?? 0);
  const fileCount = entry.files?.length ?? 0;
  const attachmentCount = imageCount + fileCount;
  if (attachmentCount === 0) {
    return resolve(msg("(empty)"));
  }
  if (imageCount > 0 && fileCount > 0) {
    return resolve(
      msg`${plural(
        { count: attachmentCount },
        {
          one: part`(${{ count: attachmentCount }} attachment)`,
          other: part`(${{ count: attachmentCount }} attachments)`,
        },
      )}`,
    );
  }
  return fileCount > 0
    ? resolve(
        msg`${plural(
          { count: attachmentCount },
          {
            one: part`(${{ count: attachmentCount }} file)`,
            other: part`(${{ count: attachmentCount }} files)`,
          },
        )}`,
      )
    : resolve(
        msg`${plural(
          { count: attachmentCount },
          {
            one: part`(${{ count: attachmentCount }} image)`,
            other: part`(${{ count: attachmentCount }} images)`,
          },
        )}`,
      );
}

/** Window capture gives the open menu priority over composer key handlers. */
export const ComposerStashMenu = memo(function ComposerStashMenu(props: {
  environmentId?: EnvironmentId | null;
  entries: ReadonlyArray<PromptStashEntry>;
  stashShortcutLabel: string | null;
  composerFormRef: RefObject<HTMLFormElement | null>;
  onRestore: (entry: PromptStashEntry) => void;
  onDelete: (entry: PromptStashEntry) => void;
  onClose: () => void;
}) {
  const {
    entries: allEntries,
    stashShortcutLabel,
    composerFormRef,
    onRestore,
    onDelete,
    onClose,
  } = props;
  const modelKeys = useAtomValue(modelMentionKeysAtom(props.environmentId ?? ""));
  const view = useOwnerWindow();
  const gt = useGT();
  const m = useMessages();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const needle = foldSearchText(query.trim());
  const entries = needle
    ? allEntries.filter(
        (entry) =>
          foldSearchText(entry.prompt).includes(needle) ||
          entry.attachments.some(({ name }) => foldSearchText(name).includes(needle)) ||
          entry.files?.some(({ name }) => foldSearchText(name).includes(needle)),
      )
    : allEntries;
  const [highlightedId, setHighlightedId] = useState<string | null>(entries[0]?.id ?? null);

  const highlightedEntry = entries.find((entry) => entry.id === highlightedId) ?? entries[0];
  const drawerRef = useRef<HTMLDivElement>(null);
  const focusBeforeOpenRef = useRef<HTMLElement | null>(null);

  // Both listeners read entries, highlight and callbacks at event time, so they subscribe
  // once for the menu's lifetime instead of on every highlight change.
  const closeOnOutsidePointer = useEffectEvent((event: PointerEvent) => {
    const drawer = drawerRef.current;
    if (
      (drawer && event.composedPath().includes(drawer)) ||
      (isElementOfAnyWindow(event.target) &&
        event.target.closest('[data-prompt-stash-badge="true"]'))
    ) {
      return;
    }
    onClose();
  });

  const filter = (value: string) => {
    setQuery(value);
    setHighlightedId(null);
    drawerRef.current?.querySelector('[data-slot="scroll-area-viewport"]')?.scrollTo(0, 0);
  };

  const handleDelete = (entry: PromptStashEntry) => {
    const index = entries.findIndex(({ id }) => id === entry.id);
    const neighbor = entries[index + 1] ?? entries[index - 1];
    setHighlightedId(neighbor?.id ?? null);
    if (!neighbor && needle) filter("");
    onDelete(entry);
  };

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229) return;
    const drawer = drawerRef.current;
    if (!drawer) return;
    const target = event.target;
    if (!isElementOfAnyWindow(target)) return;
    // Escape from any composer control (such as Stop voice input) closes the drawer, because
    // dictation leaves Escape to it; other keys stay with the composer's buttons.
    if (event.key === "Escape") {
      if (!stashDrawerTakesEscape(drawer, target)) return;
      event.preventDefault();
      event.stopPropagation();
      if (searching) {
        filter("");
        setSearching(false);
        drawerRef.current?.focus({ preventScroll: true });
        return;
      }
      onClose();
      const focusBeforeOpen = focusBeforeOpenRef.current;
      if (focusBeforeOpen?.isConnected) focusBeforeOpen.focus({ preventScroll: true });
      return;
    }
    if (
      target !== view.document.body &&
      !target.closest('[data-prompt-stash-badge="true"]') &&
      !drawer.contains(target) &&
      !composerFormRef.current?.querySelector(COMPOSER_TEXTBOX_SELECTOR)?.contains(target)
    ) {
      return;
    }
    if (
      drawer.contains(target) &&
      target !== search.current &&
      allEntries.length > 1 &&
      event.key.length === 1 &&
      event.key.trim() &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      event.preventDefault();
      event.stopPropagation();
      filter(event.key);
      setSearching(true);
      search.current?.focus();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (entries.length === 0) return;
      if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      event.stopPropagation();
      const currentIndex = entries.findIndex((entry) => entry.id === highlightedEntry?.id);
      const offset = event.key === "ArrowDown" ? 1 : -1;
      const normalizedIndex = currentIndex >= 0 ? currentIndex : offset === 1 ? -1 : 0;
      const nextIndex = (normalizedIndex + offset + entries.length) % entries.length;
      setHighlightedId(entries[nextIndex]?.id ?? null);
      const nextButton =
        drawer.querySelectorAll<HTMLButtonElement>("[data-stash-restore]")[nextIndex];
      nextButton?.scrollIntoView({ block: "nearest" });
      if (
        target !== drawer &&
        target !== search.current &&
        drawer.contains(view.document.activeElement)
      ) {
        nextButton?.focus({ preventScroll: true });
      }
      return;
    }
    if (event.key === "Enter") {
      if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) {
        // A focused restore button would otherwise fire its native click.
        if (drawer.contains(target) && target.closest("[data-stash-restore]")) {
          event.preventDefault();
        }
        return;
      }
      // Enter on a restore button follows the highlight, which can move without focus.
      if (
        drawer.contains(target) &&
        target.closest("button[aria-label]:not([data-stash-restore])")
      ) {
        return;
      }
      if (!highlightedEntry) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      suppressHeldKey("Enter", composerFormRef.current);
      onRestore(highlightedEntry);
      return;
    }
    const closeKey = isStashCloseKey(event);
    const deleteKey =
      event.key === "Backspace" &&
      (event.metaKey || event.ctrlKey) &&
      !event.shiftKey &&
      !event.altKey;
    if (!closeKey && !deleteKey) return;
    if (deleteKey && (target === search.current || !highlightedEntry)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || !highlightedEntry || (closeKey && searching)) return;
    if (deleteKey) suppressHeldKey("Backspace", composerFormRef.current);
    handleDelete(highlightedEntry);
  });

  const focusOnOpen = useEffectEvent(() => {
    const drawer = drawerRef.current;
    const active = view.document.activeElement as HTMLElement | null;
    if (!drawer || !active || drawer.contains(active)) return;
    // StrictMode replays this effect after focus has moved, so keep the first opener.
    if (typeof active.focus === "function" && !focusBeforeOpenRef.current) {
      focusBeforeOpenRef.current = active;
    }
    if (active.closest('[role="dialog"], [role="alertdialog"]')) return;
    if (allEntries.length > 1) {
      drawerRef.current?.focus({ preventScroll: true });
      return;
    }
    if (active === view.document.body || active.closest('[data-prompt-stash-badge="true"]')) return;
    const textbox = composerFormRef.current?.querySelector<HTMLElement>(COMPOSER_TEXTBOX_SELECTOR);
    if (textbox?.contains(active)) return;
    const disabledSelector =
      ':disabled, [aria-disabled="true"], [aria-readonly="true"], [contenteditable="false"]';
    if (textbox && !textbox.matches(disabledSelector)) textbox.focus({ preventScroll: true });
    if (!textbox?.contains(view.document.activeElement)) drawer.focus({ preventScroll: true });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the drawer's form, moves initial focus when opened from outside the composer and subscribes capture-phase listeners
  useEffect(() => {
    const drawer = drawerRef.current;
    if (drawer) drawerForms.set(drawer, composerFormRef);
    focusOnOpen();
    const onPointerDown = (event: PointerEvent) => closeOnOutsidePointer(event);
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);
    view.document.addEventListener("pointerdown", onPointerDown, true);
    view.addEventListener("keydown", onKeyDown, true);
    return () => {
      view.document.removeEventListener("pointerdown", onPointerDown, true);
      view.removeEventListener("keydown", onKeyDown, true);
    };
  }, [composerFormRef, view]);

  return (
    <ComposerBanner.Root
      ref={drawerRef}
      tabIndex={-1}
      className={cn(
        stashSurface,
        "pointer-events-auto flex min-h-0 w-full flex-col focus:outline-none after:shrink-0",
        allEntries.length ? "max-w-96" : "max-w-64",
      )}
      data-composer-stash-drawer="true"
    >
      <ComposerBanner.Scroll className="flex flex-col">
        <ComposerBanner.Children render={<ul role="list" />} aria-label={gt`Stashed prompts`}>
          {needle && entries.length === 0 ? (
            <li className="px-2 pt-2.5 pb-4 text-center text-secondary-label">{gt`No results found.`}</li>
          ) : (
            entries.map((entry) => {
              const { text: snippet, direction } = stashEntrySnippet(entry, m, modelKeys);
              return (
                <ComposerBanner.Row
                  render={<li />}
                  key={entry.id}
                  data-stash-entry={entry.id}
                  data-highlighted={highlightedEntry?.id === entry.id || undefined}
                  className={cn(
                    "relative rounded-(--stash-radius) px-0.5 py-0.5",
                    highlightedEntry?.id === entry.id &&
                      "bg-foreground/5 dark:bg-foreground/8 forced-colors:outline-2 forced-colors:outline-solid forced-colors:-outline-offset-2",
                  )}
                  onMouseMove={() => {
                    if (highlightedId !== entry.id) setHighlightedId(entry.id);
                  }}
                  onFocus={() => setHighlightedId(entry.id)}
                >
                  <ComposerBanner.Content>
                    <Tooltip
                      onOpenChange={(open, details) => {
                        if (!open) return;
                        const label = details.trigger?.firstElementChild;
                        if (label && label.scrollWidth <= label.clientWidth) details.cancel();
                      }}
                    >
                      <TooltipTrigger
                        render={<button type="button" />}
                        className="min-w-0 flex-1 cursor-pointer text-start text-foreground outline-none before:absolute before:inset-0 before:rounded-(--stash-radius) focus-visible:before:ring-2 focus-visible:before:ring-inset focus-visible:before:ring-ring"
                        data-stash-restore={entry.id}
                        dir={direction}
                        aria-label={gt`Restore stashed prompt: ${{ snippet }}`}
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() => onRestore(entry)}
                      >
                        <span className="block truncate">{snippet}</span>
                      </TooltipTrigger>
                      <TooltipPopup side="left" sideOffset={18} dir={direction}>
                        {snippet}
                      </TooltipPopup>
                    </Tooltip>
                  </ComposerBanner.Content>
                  <ComposerBanner.Actions>
                    {entry.pendingImageCount ? (
                      <span className="shrink-0 text-muted-foreground">
                        {gt`${plural(
                          { count: entry.pendingImageCount },
                          {
                            one: part`saving ${{ count: entry.pendingImageCount }} image…`,
                            other: part`saving ${{ count: entry.pendingImageCount }} images…`,
                          },
                        )}`}
                      </span>
                    ) : missingImageCount(entry) > 0 ? (
                      <span className="shrink-0 text-warning-foreground">
                        {gt`${plural(
                          { count: missingImageCount(entry) },
                          {
                            one: part`${{ count: missingImageCount(entry) }} image dropped`,
                            other: part`${{ count: missingImageCount(entry) }} images dropped`,
                          },
                        )}`}
                      </span>
                    ) : null}
                    {entry.attachments.length > 0 ? (
                      <span className="flex shrink-0 items-center -space-x-1.5">
                        {entry.attachments.slice(0, 3).map((attachment) => (
                          <img
                            key={attachment.id}
                            src={attachment.dataUrl}
                            alt=""
                            aria-hidden="true"
                            className="size-4 rounded border border-border/70 object-cover"
                          />
                        ))}
                      </span>
                    ) : null}
                    {(entry.files?.length ?? 0) > 0 ? (
                      <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                        <FileIcon className="size-3" aria-hidden />
                        {entry.files!.length}
                      </span>
                    ) : null}
                    <span className="grid min-w-6 place-items-end items-center">
                      <time
                        dateTime={entry.createdAt}
                        className="col-start-1 row-start-1 pe-1.5 text-2xs text-secondary-label tabular-nums group-data-highlighted/banner-row:group-hover/banner-row:invisible group-focus-within/banner-row:invisible pointer-coarse:hidden"
                      >
                        <RelativeTime timestamp={entry.createdAt} />
                      </time>
                      <ComposerBanner.Dismiss
                        variant="quiet-destructive"
                        className="z-10 col-start-1 row-start-1 pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-data-highlighted/banner-row:group-hover/banner-row:pointer-events-auto pointer-fine:group-data-highlighted/banner-row:group-hover/banner-row:opacity-100 pointer-fine:group-focus-within/banner-row:pointer-events-auto pointer-fine:group-focus-within/banner-row:opacity-100"
                        aria-label={gt`Delete stashed prompt`}
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() => handleDelete(entry)}
                      />
                    </span>
                  </ComposerBanner.Actions>
                </ComposerBanner.Row>
              );
            })
          )}
        </ComposerBanner.Children>
      </ComposerBanner.Scroll>
      {searching ? (
        <div className="relative mt-px flex min-h-7 min-w-0 shrink-0 items-center ps-2 pe-0.5 text-secondary-label before:absolute before:inset-x-2 before:bottom-full before:h-px before:bg-border/50">
          <SearchIcon aria-hidden className="size-3 shrink-0" />
          <Input
            ref={search}
            className="min-w-0 flex-1"
            unstyled
            size="compact"
            type="search"
            autoFocus
            aria-label={gt`Search`}
            placeholder={gt`Search`}
            value={query}
            onChange={(event) => filter(event.currentTarget.value)}
          />
          <ComposerBanner.Dismiss
            variant="quiet"
            aria-label={gt`Clear search`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              filter("");
              setSearching(false);
              drawerRef.current?.focus({ preventScroll: true });
            }}
          />
        </div>
      ) : null}
      {allEntries.length === 0 ? (
        <ComposerBanner.Row
          render={<button type="button" />}
          aria-label={gt`Close stash`}
          onPointerDown={(event) => event.preventDefault()}
          onClick={onClose}
          className="min-h-7 text-secondary-label [&:is(button)]:rounded-(--stash-radius)"
        >
          <ComposerBanner.Icon>
            <BookmarkIcon />
          </ComposerBanner.Icon>
          <ComposerBanner.Content>
            <span>
              <T>Nothing stashed yet.</T>
            </span>
          </ComposerBanner.Content>
          <ComposerBanner.Actions>
            {stashShortcutLabel ? (
              <>
                <KbdShortcut>{stashShortcutLabel}</KbdShortcut>
                <span className="sr-only">
                  <T>
                    Press <Var>{stashShortcutLabel}</Var> with a prompt in the composer to stash it.
                  </T>
                </span>
              </>
            ) : null}
            <ComposerBanner.ToggleIcon expanded />
          </ComposerBanner.Actions>
        </ComposerBanner.Row>
      ) : null}
    </ComposerBanner.Root>
  );
});
