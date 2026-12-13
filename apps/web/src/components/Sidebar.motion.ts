const motionTiming = { duration: 150, easing: "ease-out" };
export const sidebarGroupMotionTiming = { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };
const rowTravel = (height: number) => Math.min(height, 40);
// Fades clone removed rows and animate clones and entries; intervening layout reads force reflows.
const MAX_FADED_ROWS_PER_UPDATE = 40;

type RowPosition = { top: number; left: number; width: number; height: number; expanded?: boolean };

function progress(animation: Animation) {
  if (animation.playState === "finished") return 1;
  const timing = animation.effect?.getComputedTiming();
  if (timing?.progress !== null && timing?.progress !== undefined) return timing.progress;
  if (
    typeof timing?.localTime === "number" &&
    typeof timing.endTime === "number" &&
    timing.localTime >= timing.endTime
  ) {
    return 1;
  }
  return 0;
}

type ClipCover = { readonly start: number; readonly end: number };

/**
 * A row laid out at `top` travelling from `fromY` to `toY` while its opacity goes from
 * `fromOpacity` to `toOpacity`. With `cover`, whatever of the row is above that line is clipped,
 * so a grouped row slides out from under its heading, or back under it, instead of over it. The
 * clip changes slope where the row's edges cross the line, so those points get keyframes.
 */
function travelFrames(
  top: number,
  height: number,
  fromY: number,
  toY: number,
  fromOpacity: number,
  toOpacity: number,
  cover?: ClipCover,
): Keyframe[] {
  const offsets = new Set([0, 1]);
  if (cover !== undefined) {
    const startRel = top + fromY - cover.start;
    const endRel = top + toY - cover.end;
    if (endRel !== startRel) {
      for (const edge of [0, -height]) {
        const offset = (edge - startRel) / (endRel - startRel);
        if (offset > 0 && offset < 1) offsets.add(offset);
      }
    }
  }
  return [...offsets]
    .toSorted((a, b) => a - b)
    .map((offset) => {
      const y = fromY + (toY - fromY) * offset;
      const frame: Keyframe = {
        offset,
        opacity: fromOpacity + (toOpacity - fromOpacity) * offset,
        transform: `translateY(${y}px)`,
      };
      if (cover !== undefined) {
        const coverAt = cover.start + (cover.end - cover.start) * offset;
        const hidden = Math.min(height, Math.max(0, coverAt - (top + y)));
        frame.clipPath = `inset(${hidden}px 0px 0px 0px)`;
      }
      return frame;
    });
}

const GROUP_MEMBER = '[data-sidebar-parent^="group:"]';
const GROUP_HEADING = '[data-sidebar-row^="group:"]';
const groupOf = (node: HTMLElement) =>
  (node.matches(GROUP_MEMBER) ? node : node.querySelector<HTMLElement>(GROUP_MEMBER))?.dataset
    .sidebarParent;
const rowKey = (node: HTMLElement) =>
  node.dataset.sidebarRow ??
  node.querySelector<HTMLElement>("[data-sidebar-row]")?.dataset.sidebarRow;

/** Position the list so all direct children's offsetTop share an origin. */
export function createSidebarListMotion(parent: HTMLUListElement) {
  let positions: Map<HTMLElement, RowPosition> | null = null;
  let disposed = false;
  const reducedMotion = parent.ownerDocument.defaultView?.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  const running = new Map<HTMLElement, { animation: Animation; offset: number }>();
  const entering = new Map<
    HTMLElement,
    { animation: Animation; travel: number; opacity: number }
  >();
  const exiting = new Map<HTMLElement, Animation>();
  let released: { tops: Map<HTMLElement, number>; scrollTop: number } | null = null;
  const scroller = parent.closest<HTMLElement>('[data-slot="scroll-area-viewport"]');
  const originalPaddingBottom = parent.style.paddingBottom;
  let releasePadding = 0;
  let scrollTop = scroller?.scrollTop ?? 0;
  const setReleasePadding = (padding: number) => {
    releasePadding = padding;
    parent.style.paddingBottom = padding > 0 ? `${padding}px` : originalPaddingBottom;
  };
  const trimReleasePadding = () => {
    if (!scroller || releasePadding === 0) return;
    const spare = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
    if (spare > 0) setReleasePadding(Math.max(0, releasePadding - spare));
  };
  const trackScroll = () => {
    const nextTop = scroller?.scrollTop ?? 0;
    if (nextTop < scrollTop) trimReleasePadding();
    scrollTop = nextTop;
  };
  scroller?.addEventListener("scroll", trackScroll, { passive: true });

  const remainingOffset = (node: HTMLElement) => {
    const current = running.get(node);
    const run = current ? current.offset * (1 - progress(current.animation)) : 0;
    const entry = entering.get(node);
    const enter = entry ? entry.travel * (1 - progress(entry.animation)) : 0;
    return run + enter;
  };
  const clearFades = () => {
    for (const entry of entering.values()) entry.animation.cancel();
    for (const animation of exiting.values()) animation.cancel();
    for (const node of exiting.keys()) node.remove();
    entering.clear();
    exiting.clear();
  };
  const fadeOut = (
    node: HTMLElement,
    position: RowPosition,
    travel: number,
    shift: number,
    cover?: ClipCover,
    timing = motionTiming,
  ) => {
    if (position.height === 0) return;
    const top = position.top + remainingOffset(node) + shift;
    const clone = node.cloneNode(true) as HTMLElement;
    for (const element of [clone, ...clone.querySelectorAll("*")]) {
      for (const attribute of Array.from(element.attributes)) {
        if (
          (attribute.name === "id" && element.namespaceURI !== "http://www.w3.org/2000/svg") ||
          attribute.name === "data-thread-item" ||
          attribute.name === "data-thread-selection-safe" ||
          attribute.name === "data-testid"
        ) {
          element.removeAttribute(attribute.name);
        }
      }
    }
    clone.setAttribute("aria-hidden", "true");
    clone.inert = true;
    Object.assign(clone.style, {
      position: "absolute",
      top: `${top}px`,
      left: `${position.left}px`,
      width: `${position.width}px`,
      height: `${position.height}px`,
      margin: "0",
      boxSizing: "border-box",
      contentVisibility: "visible",
      transform: "none",
      transition: "none",
      pointerEvents: "none",
    });
    parent.append(clone);
    const entry = entering.get(node);
    const entryProgress = entry
      ? entry.opacity + (1 - entry.opacity) * progress(entry.animation)
      : 1;
    const animation = clone.animate(
      travelFrames(top, position.height, 0, travel, entryProgress, 0, cover),
      { ...timing, fill: "forwards" },
    );
    exiting.set(clone, animation);
    animation.addEventListener(
      "finish",
      () => {
        clone.remove();
        exiting.delete(clone);
      },
      { once: true },
    );
  };

  const cancel = (node: HTMLElement) => {
    running.get(node)?.animation.cancel();
    running.delete(node);
  };
  const suspend = () => {
    for (const node of running.keys()) cancel(node);
    clearFades();
    positions = null;
    released = null;
  };
  const move = (node: HTMLElement, offset: number, timing = motionTiming) => {
    cancel(node);
    const entry = entering.get(node);
    if (entry) entry.travel = 0;
    if (offset === 0 && !entry) return;
    const animation = node.animate(
      [{ transform: `translateY(${offset}px)` }, { transform: "translateY(0px)" }],
      timing,
    );
    running.set(node, { animation, offset });
    animation.addEventListener(
      "finish",
      () => {
        if (running.get(node)?.animation === animation) running.delete(node);
      },
      { once: true },
    );
  };

  return {
    update(animate: boolean) {
      if (disposed) return;
      // A hidden list (the closed narrow sheet stays mounted) reports zero
      // offsets, which would make the first pass after it opens animate every row.
      if (parent.getClientRects().length === 0) {
        suspend();
        return;
      }
      if (released !== null && scroller !== null) {
        // Removing drag-only overflow can clamp the viewport. Keep only the space the release
        // position needs; scrolling back up removes it without moving any visible row.
        const missing = released.scrollTop - (scroller.scrollHeight - scroller.clientHeight);
        if (missing > 0) setReleasePadding(releasePadding + missing);
        scroller.scrollTop = released.scrollTop;
      } else trimReleasePadding();
      const next = new Map(
        Array.from(parent.children)
          .filter((node): node is HTMLElement => node instanceof HTMLElement && !exiting.has(node))
          .map((node) => [
            node,
            {
              top: node.offsetTop,
              left: node.offsetLeft,
              width: node.offsetWidth,
              height: node.offsetHeight,
              expanded: node.querySelector(GROUP_HEADING)?.getAttribute("aria-expanded") === "true",
            },
          ]),
      );
      let fadeCount = 0;
      if (positions !== null) {
        for (const [node, position] of positions) {
          if (!next.has(node) && position.height > 0) fadeCount++;
        }
        for (const [node, position] of next) {
          if (!positions.has(node) && position.height > 0) fadeCount++;
        }
      }
      const shouldAnimate =
        animate &&
        positions !== null &&
        !reducedMotion?.matches &&
        fadeCount <= MAX_FADED_ROWS_PER_UPDATE;
      // A removal near the bottom shrinks the list and the browser clamps scrollTop, moving
      // every row on screen; offsets include that shift so those rows slide instead of jump.
      let shift = 0;
      if (scroller !== null) {
        const max = scroller.scrollHeight - scroller.clientHeight;
        if (scrollTop > max && scroller.scrollTop >= max - 1)
          shift = scroller.scrollTop - scrollTop;
      }
      const movedDelta = new Map<HTMLElement, number>();
      const nextOrder = [...next.keys()];
      const oldOrder = positions === null ? [] : [...positions.keys()];
      const ridingDelta = (
        order: readonly HTMLElement[],
        index: number,
        retained: (node: HTMLElement) => boolean,
      ) => {
        for (let cursor = index - 1; cursor >= 0; cursor--) {
          const node = order[cursor]!;
          const delta = movedDelta.get(node);
          if (delta !== undefined) return delta;
          if (retained(node)) return remainingOffset(node);
        }
        return undefined;
      };
      if (shouldAnimate) {
        for (const [node, position] of next) {
          const previousTop = positions!.get(node)?.top;
          if (previousTop === undefined || previousTop + shift === position.top) continue;
          movedDelta.set(node, previousTop + remainingOffset(node) - position.top + shift);
        }
      }
      // Every member travels by the whole group's height, preserving the spacing between labels.
      // Only toggles use this path; settling a thread in an open group keeps the normal row motion.
      const toggled = new Map<
        string,
        { cover: ClipCover; height: number; headingDelta: number; headingShift: number }
      >();
      if (shouldAnimate) {
        for (const [node, position] of next) {
          const heading = node.querySelector<HTMLElement>(GROUP_HEADING);
          const id = heading?.dataset.sidebarRow;
          const previous = positions!.get(node);
          if (id === undefined || !previous || previous.expanded === position.expanded) continue;
          const source = position.expanded ? next : positions!;
          const origin = position.expanded ? position : previous;
          let bottom = origin.top + origin.height;
          for (const [member, bounds] of source) {
            if (groupOf(member) === id) bottom = Math.max(bottom, bounds.top + bounds.height);
          }
          const height = bottom - origin.top - origin.height;
          if (height <= 0) continue;
          const headingDelta = movedDelta.get(node) ?? 0;
          const coverEnd = position.top + position.height;
          toggled.set(id, {
            cover: { start: coverEnd + headingDelta, end: coverEnd },
            height,
            headingDelta,
            headingShift: position.top - previous.top,
          });
        }
      }
      const timing = toggled.size > 0 ? sidebarGroupMotionTiming : motionTiming;
      const resuming = new Map<string, { top: number; opacity: number }>();
      if (shouldAnimate && exiting.size > 0) {
        const arriving = new Set(nextOrder.filter((node) => !positions!.has(node)).map(rowKey));
        for (const [clone, animation] of exiting) {
          const key = rowKey(clone);
          if (key === undefined || !arriving.has(key)) continue;
          const style = getComputedStyle(clone);
          resuming.set(key, {
            top: clone.offsetTop + new DOMMatrixReadOnly(style.transform).m42,
            opacity: Number(style.opacity),
          });
          animation.cancel();
          clone.remove();
          exiting.delete(clone);
        }
      }
      if (!shouldAnimate) clearFades();
      else {
        for (const [node, position] of positions!) {
          if (next.has(node)) continue;
          const group = toggled.get(groupOf(node) ?? "");
          if (group !== undefined) {
            fadeOut(
              node,
              position,
              group.headingShift - group.height - remainingOffset(node) - shift,
              shift,
              group.cover,
              timing,
            );
            continue;
          }
          const delta = ridingDelta(oldOrder, oldOrder.indexOf(node), (n) => next.has(n));
          fadeOut(node, position, delta === undefined ? rowTravel(position.height) : -delta, shift);
        }
      }
      for (const [node, entry] of entering) {
        if (!next.has(node)) {
          entry.animation.cancel();
          entering.delete(node);
        }
      }
      for (const node of running.keys()) {
        if (!shouldAnimate || !next.has(node)) cancel(node);
      }
      if (shouldAnimate) {
        for (const [index, node] of nextOrder.entries()) {
          const position = next.get(node)!;
          const previousTop = positions!.get(node)?.top;
          if (previousTop === undefined) {
            if (position.height > 0) {
              const group = toggled.get(groupOf(node) ?? "");
              const resumed = resuming.get(rowKey(node) ?? "");
              const delta =
                resumed !== undefined
                  ? resumed.top - position.top
                  : group !== undefined
                    ? -group.height + group.headingDelta
                    : ridingDelta(nextOrder, index, (n) => positions!.has(n));
              const travel = delta === undefined ? -rowTravel(position.height) : delta;
              const opacity = resumed?.opacity ?? 0;
              const animation = node.animate(
                travelFrames(position.top, position.height, travel, 0, opacity, 1, group?.cover),
                timing,
              );
              entering.set(node, { animation, travel, opacity });
              animation.addEventListener(
                "finish",
                () => {
                  if (entering.get(node)?.animation === animation) entering.delete(node);
                },
                { once: true },
              );
            }
            continue;
          }
          const delta = movedDelta.get(node);
          // Computed progress includes easing; carry forward only our translation, never dnd-kit's
          // transforms.
          if (delta !== undefined) move(node, delta, timing);
        }
      }
      if (released !== null) {
        if (!reducedMotion?.matches) {
          for (const [node, position] of next) {
            const top = released.tops.get(node);
            if (top !== undefined) move(node, top - position.top);
          }
        }
        released = null;
      }
      positions = next;
      if (scroller !== null) scrollTop = scroller.scrollTop;
    },
    release(labelHeight: number) {
      suspend();
      const offset = Math.min(labelHeight, scroller?.scrollTop ?? 0);
      const origin = parent.getBoundingClientRect().top + offset;
      released = {
        tops: new Map(
          Array.from(parent.children)
            .filter(
              (node): node is HTMLElement => node instanceof HTMLElement && !exiting.has(node),
            )
            .map((node) => [node, node.getBoundingClientRect().top - origin]),
        ),
        scrollTop: (scroller?.scrollTop ?? 0) - offset,
      };
    },
    suspend,
    dispose() {
      suspend();
      scroller?.removeEventListener("scroll", trackScroll);
      parent.style.paddingBottom = originalPaddingBottom;
      disposed = true;
    },
  };
}
