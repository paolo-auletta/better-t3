import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { isStandaloneIssueLink } from "@t3tools/client-runtime/issue-links";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { PullRequestContextMetadata } from "@t3tools/contracts/composerContext";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { type RefObject, useEffect, useEffectEvent } from "react";

import { eventDocument, isElementOfAnyWindow } from "~/lib/ownerWindow";

import { COMPOSER_MENTION_DRAG_TYPE } from "./composerMentionDrag";
import {
  endThreadContextDrag,
  findThreadContextDropTarget,
  moveThreadContextDrag,
  overThreadContextTarget,
} from "./threadContextDrag";

/** Something the app names that a message can refer to, as a drag carries it. */
const DraggedReference = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("thread"),
    environmentId: EnvironmentId,
    threadId: ThreadId,
    title: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("pull-request"),
    pullRequest: PullRequestContextMetadata,
  }),
  /** A pull request or issue known only by its address. */
  Schema.Struct({ type: Schema.Literal("link"), url: Schema.String, title: Schema.String }),
  Schema.Struct({
    type: Schema.Literal("file"),
    /** Where the path is; a composer in another environment cannot use it. */
    environmentId: Schema.NullOr(EnvironmentId),
    path: Schema.String,
  }),
  /** Text the composer already turns into chips, as the file tree writes it. */
  Schema.Struct({ type: Schema.Literal("mention"), text: Schema.String }),
]);
export type DraggedReference = typeof DraggedReference.Type;

const REFERENCE_DRAG_TYPE = "application/x-t3code-reference";
const REFERENCE_ATTRIBUTE = "data-drag-reference";
const REFERENCE_DROP_EVENT = "t3-reference-drop";

const ReferenceJson = Schema.fromJsonString(DraggedReference);
const decodeReference = Schema.decodeUnknownOption(ReferenceJson);
const encodeReference = Schema.encodeSync(ReferenceJson);

/** Spread on whatever shows a reference, so dragging it into a chat adds it to the message. */
export function referenceDragProps(reference: DraggedReference) {
  return { draggable: true, [REFERENCE_ATTRIBUTE]: encodeReference(reference) } as const;
}

/** The pull request or issue a web address names, or null for any other page. */
export function referenceFromUrl(url: string, title: string): DraggedReference | null {
  return sourceControlClients.parseChangeRequestUrl(url) !== null ||
    sourceControlClients.parseIssueUrl(url) !== null ||
    isStandaloneIssueLink(url)
    ? { type: "link", url, title }
    : null;
}

export function referenceTitle(reference: DraggedReference): string {
  switch (reference.type) {
    case "thread":
      return reference.title;
    case "pull-request":
      return `#${reference.pullRequest.number} ${reference.pullRequest.title}`;
    case "link":
      return reference.title || reference.url;
    case "file":
      return reference.path.slice(reference.path.lastIndexOf("/") + 1) || reference.path;
    case "mention":
      return "";
  }
}

function referenceOfElement(element: Element): DraggedReference | null {
  const written = element.getAttribute(REFERENCE_ATTRIBUTE);
  if (written !== null) return Option.getOrNull(decodeReference(written));
  const href = element.getAttribute("href");
  return href === null ? null : referenceFromUrl(href, element.textContent.trim());
}

/** A chip like the one the drop leaves, instead of a faded copy of the whole row. */
function setDragChip(event: DragEvent, element: Element, title: string) {
  const owner = element.ownerDocument;
  const chip = owner.createElement("div");
  chip.className =
    "fixed -left-[999px] top-0 flex max-w-72 items-center gap-2 rounded-lg border bg-popover px-3 py-2 text-sm text-foreground shadow-lg";
  const icon = element.querySelector("svg, img")?.cloneNode(true) as Element | undefined;
  icon?.setAttribute("class", "size-4 shrink-0 text-secondary-label");
  const label = owner.createElement("span");
  label.className = "truncate";
  label.textContent = title;
  chip.append(...(icon ? [icon] : []), label);
  owner.body.append(chip);
  event.dataTransfer?.setDragImage(chip, -12, -12);
  // The browser takes its picture when this event ends.
  setTimeout(() => chip.remove());
}

const carriesReference = (transfer: DataTransfer | null): transfer is DataTransfer =>
  transfer !== null &&
  (transfer.types.includes(REFERENCE_DRAG_TYPE) ||
    transfer.types.includes(COMPOSER_MENTION_DRAG_TYPE));

function readReference(transfer: DataTransfer): DraggedReference | null {
  const written = transfer.getData(REFERENCE_DRAG_TYPE);
  if (written) return Option.getOrNull(decodeReference(written));
  const mention = transfer.getData(COMPOSER_MENTION_DRAG_TYPE);
  return mention ? { type: "mention", text: mention } : null;
}

/** Hands `reference` to the composer that `element` sits in or around. */
export function dropReference(element: Element, reference: DraggedReference): boolean {
  const { target } = findThreadContextDropTarget(element);
  target?.dispatchEvent(new CustomEvent(REFERENCE_DROP_EVENT, { detail: reference }));
  return target !== null;
}

/**
 * One drag for everything a message can refer to, in this window or a thread pop-out: a chat, a
 * subagent, a pull request, an issue or a file. Dropping it anywhere on a chat adds it there.
 */
export function startReferenceDrag(view: Document): () => void {
  let dragging = false;
  const end = () => {
    if (!dragging) return;
    dragging = false;
    endThreadContextDrag();
  };
  const onDragStart = (event: DragEvent) => {
    end();
    if (event.defaultPrevented || !event.dataTransfer || !isElementOfAnyWindow(event.target)) {
      return;
    }
    const element = event.target.closest(`[${REFERENCE_ATTRIBUTE}], a[href]`);
    const reference = element === null ? null : referenceOfElement(element);
    if (element === null || reference === null) return;
    event.dataTransfer.setData(REFERENCE_DRAG_TYPE, encodeReference(reference));
    const title = referenceTitle(reference);
    if (!event.dataTransfer.types.includes("text/uri-list")) {
      event.dataTransfer.setData("text/plain", title);
    }
    setDragChip(event, element, title);
  };
  const onDragOver = (event: DragEvent) => {
    if (!carriesReference(event.dataTransfer) || !isElementOfAnyWindow(event.target)) return;
    dragging = true;
    const found = findThreadContextDropTarget(event.target);
    overThreadContextTarget(found);
    if (found.target === null) return;
    // The composer's editor and the chat's file drop would each take it too.
    event.preventDefault();
    event.stopPropagation();
    // The file tree only allows a move.
    event.dataTransfer.dropEffect = event.dataTransfer.effectAllowed === "move" ? "move" : "copy";
  };
  const onDragLeave = (event: DragEvent) => {
    if (event.relatedTarget === null) end();
  };
  const onDrop = (event: DragEvent) => {
    if (!carriesReference(event.dataTransfer) || !isElementOfAnyWindow(event.target)) return;
    const reference = readReference(event.dataTransfer);
    end();
    if (findThreadContextDropTarget(event.target).target === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (reference !== null) dropReference(event.target, reference);
  };
  view.addEventListener("dragstart", onDragStart);
  view.addEventListener("dragover", onDragOver, true);
  view.addEventListener("dragleave", onDragLeave, true);
  view.addEventListener("drop", onDrop, true);
  view.addEventListener("dragend", end, true);
  return () => {
    end();
    view.removeEventListener("dragstart", onDragStart);
    view.removeEventListener("dragover", onDragOver, true);
    view.removeEventListener("dragleave", onDragLeave, true);
    view.removeEventListener("drop", onDrop, true);
    view.removeEventListener("dragend", end, true);
  };
}

/**
 * The same drop for a control the pointer already drags, such as a panel tab. Call it when the drag
 * starts; the function it returns ends it and says whether a chat took the reference.
 */
export function followPointerReferenceDrag(
  event: Event,
  reference: DraggedReference,
): (cancelled: boolean) => boolean {
  const view = eventDocument(event);
  let point: { x: number; y: number } | null = null;
  const onMove = (move: PointerEvent) => {
    point = { x: move.clientX, y: move.clientY };
    const over = view.elementFromPoint(point.x, point.y);
    if (over !== null && findThreadContextDropTarget(over).target !== null) {
      moveThreadContextDrag(point, { title: referenceTitle(reference), count: 1, reference: true });
    } else {
      endThreadContextDrag();
    }
  };
  view.addEventListener("pointermove", onMove);
  return (cancelled) => {
    view.removeEventListener("pointermove", onMove);
    endThreadContextDrag();
    const over = point === null ? null : view.elementFromPoint(point.x, point.y);
    return !cancelled && over !== null && dropReference(over, reference);
  };
}

export function useReferenceDrop(
  targetRef: RefObject<EventTarget | null>,
  onDrop: (reference: DraggedReference) => void,
) {
  const handleDrop = useEffectEvent(onDrop);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes the composer to references dropped on its chat
  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    const listener = (event: Event) => handleDrop((event as CustomEvent<DraggedReference>).detail);
    target.addEventListener(REFERENCE_DROP_EVENT, listener);
    return () => target.removeEventListener(REFERENCE_DROP_EVENT, listener);
  }, [targetRef]);
}

// The desktop app drags a file as the real one, so a drop back into the app arrives as any other
// file would. Remembering what left lets that drop be the reference it started as.
let fileInFlight: Extract<DraggedReference, { type: "file" }> | null = null;

export function rememberDraggedFile(environmentId: EnvironmentId, path: string) {
  fileInFlight = { type: "file", environmentId, path };
  window.addEventListener("pointerdown", () => (fileInFlight = null), {
    capture: true,
    once: true,
  });
}

/** The app's own file these dropped files are, or null when they come from outside. */
export function takeDraggedFile(files: ReadonlyArray<{ readonly name: string }>) {
  const reference = fileInFlight;
  fileInFlight = null;
  return reference !== null && files.length === 1 && referenceTitle(reference) === files[0]!.name
    ? reference
    : null;
}
