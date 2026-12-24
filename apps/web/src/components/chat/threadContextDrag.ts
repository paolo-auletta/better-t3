import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type RefObject, useEffect, useEffectEvent, useSyncExternalStore } from "react";

import type { ThreadContextDropRef } from "./threadContextDrop.logic";

export const THREAD_CONTEXT_DROP_EVENT = "t3-thread-context-drop";

export function useThreadContextDrop(
  targetRef: RefObject<EventTarget | null>,
  environmentId: EnvironmentId,
  targetKey: string,
  onDrop: (refs: ReadonlyArray<ThreadContextDropRef>, isActive: () => boolean) => void,
) {
  const handleDrop = useEffectEvent(onDrop);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes the target element to thread-context drop events and marks old drops inactive
  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    let active = true;
    const listener = (event: Event) =>
      handleDrop((event as CustomEvent<ReadonlyArray<ThreadContextDropRef>>).detail, () => active);
    target.addEventListener(THREAD_CONTEXT_DROP_EVENT, listener);
    return () => {
      active = false;
      target.removeEventListener(THREAD_CONTEXT_DROP_EVENT, listener);
    };
  }, [
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- A new environment or target ends the previous listener, so isActive reports false to drops still in flight for it.
    environmentId,
    targetKey,
    targetRef,
  ]);
}

const DROP_TARGET_ATTRIBUTE = "data-thread-context-drop";
/** A larger area, such as a whole chat, that hands drops anywhere inside it to its drop target. */
const DROP_ZONE_ATTRIBUTE = "data-thread-context-zone";
const DROP_OVER_ATTRIBUTE = "data-thread-context-over";

export interface ThreadContextDragGhost {
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly count: number;
  /** Any reference, not a chat from the sidebar. */
  readonly reference?: boolean;
}

/** A drag the browser draws itself, so only the drop overlay shows. */
const NATIVE_DRAG: ThreadContextDragGhost = { x: 0, y: 0, title: "", count: 1, reference: true };

let ghost: ThreadContextDragGhost | null = null;
const listeners = new Set<() => void>();

function setGhost(next: ThreadContextDragGhost | null) {
  if (ghost === next) return;
  ghost = next;
  for (const listener of listeners) listener();
}

/** How many threads are being dragged, or 0. Changes only when a drag starts or ends. */
export function useThreadContextDragCount(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ghost?.count ?? 0,
    () => 0,
  );
}

/** Whether what is dragged is any reference, rather than chats from the sidebar. */
export function useIsReferenceDrag(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ghost?.reference === true,
    () => false,
  );
}

export function useThreadContextDragGhost(): ThreadContextDragGhost | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (ghost === NATIVE_DRAG ? null : ghost),
    () => null,
  );
}

let overTarget: HTMLElement | null = null;
let overZone: HTMLElement | null = null;

interface ThreadContextDropPlace {
  readonly target: HTMLElement | null;
  readonly zone: HTMLElement | null;
}

/** The composer a drop on `element` goes to, and the chat around it that shows the overlay. */
export function findThreadContextDropTarget(element: Element | null): ThreadContextDropPlace {
  const zone = element?.closest<HTMLElement>(`[${DROP_ZONE_ATTRIBUTE}]`) ?? null;
  const target =
    element?.closest<HTMLElement>(`[${DROP_TARGET_ATTRIBUTE}]`) ??
    zone?.querySelector<HTMLElement>(`[${DROP_TARGET_ATTRIBUTE}]`) ??
    null;
  // A zone only counts while it holds a target, so an overlay never promises a drop that does nothing.
  return { target, zone: target && zone?.contains(target) ? zone : null };
}

const findDropTarget = (point: { x: number; y: number }) =>
  findThreadContextDropTarget(document.elementFromPoint(point.x, point.y));

function markOver(current: HTMLElement | null, next: HTMLElement | null): HTMLElement | null {
  if (next !== current) {
    current?.removeAttribute(DROP_OVER_ATTRIBUTE);
    next?.setAttribute(DROP_OVER_ATTRIBUTE, "true");
  }
  return next;
}

export function moveThreadContextDrag(
  point: { x: number; y: number },
  label: Pick<ThreadContextDragGhost, "title" | "count" | "reference">,
) {
  const { target, zone } = findDropTarget(point);
  overTarget = markOver(overTarget, target);
  overZone = markOver(overZone, zone);
  setGhost({ x: point.x, y: point.y, ...label });
}

/** Marks where a drag the browser runs would drop. */
export function overThreadContextTarget(place: ThreadContextDropPlace) {
  overTarget = markOver(overTarget, place.target);
  overZone = markOver(overZone, place.zone);
  setGhost(NATIVE_DRAG);
}

export function endThreadContextDrag() {
  overTarget = markOver(overTarget, null);
  overZone = markOver(overZone, null);
  setGhost(null);
}

export function dropThreadContext(
  point: { x: number; y: number },
  threads: ReadonlyArray<ThreadContextDropRef>,
): boolean {
  const { target } = findDropTarget(point);
  if (!target || threads.length === 0) return false;
  target.dispatchEvent(new CustomEvent(THREAD_CONTEXT_DROP_EVENT, { detail: threads }));
  return true;
}

export function threadContextDropTargetProps() {
  return { [DROP_TARGET_ATTRIBUTE]: "true" } as const;
}

/** Spread on an area, such as a whole chat, whose drops go to the drop target inside it. */
export function threadContextDropZoneProps() {
  return { [DROP_ZONE_ATTRIBUTE]: "true" } as const;
}
