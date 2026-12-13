import { describe, expect, it } from "vite-plus/test";
import { createSidebarListMotion } from "./Sidebar.motion";

const GROUP = "group:active:g1";
const HEADING_HEIGHT = 36;
const ROW_HEIGHT = 52;

function row(height: number, attributes: Record<string, string>) {
  const li = document.createElement("li");
  li.style.height = `${height}px`;
  const inner = document.createElement("div");
  for (const [name, value] of Object.entries(attributes)) inner.setAttribute(name, value);
  li.append(inner);
  return li;
}
const member = (key: string) =>
  row(ROW_HEIGHT, { "data-sidebar-row": key, "data-sidebar-parent": GROUP });

/** Each keyframe as numbers: opacity, translateY, and the clip's top inset (null: no clip). */
function frames(node: Element) {
  const [animation] = node.getAnimations();
  expect(animation).toBeDefined();
  return (animation!.effect as KeyframeEffect).getKeyframes().map((frame) => ({
    opacity: Number(frame.opacity),
    y: Number(/translateY\((-?[\d.]+)px\)/.exec(String(frame.transform))?.[1]),
    clip:
      frame.clipPath === undefined
        ? null
        : Number(/inset\((-?[\d.]+)px/.exec(String(frame.clipPath))?.[1]),
  }));
}

function mountList() {
  const list = document.createElement("ul");
  Object.assign(list.style, { position: "relative", margin: "0", padding: "0", listStyle: "none" });
  document.body.append(list);
  const head = row(HEADING_HEIGHT, { "data-sidebar-row": GROUP, "aria-expanded": "true" });
  const members = [member("t1"), member("t2")];
  const after = row(ROW_HEIGHT, { "data-sidebar-row": "t3" });
  list.append(head, ...members, after);
  const motion = createSidebarListMotion(list);
  motion.update(false);
  return {
    list,
    head,
    members,
    after,
    motion,
    [Symbol.dispose]() {
      motion.dispose();
      list.remove();
    },
  };
}

describe("sidebar list motion for thread groups", () => {
  it("slides a collapsing group as one clipped block", () => {
    using mounted = mountList();
    for (const node of mounted.members) node.remove();
    mounted.head.firstElementChild!.setAttribute("aria-expanded", "false");
    mounted.motion.update(true);

    const clones = [...mounted.list.children].filter((node) => node.getAttribute("aria-hidden"));
    expect(clones).toHaveLength(2);
    for (const clone of clones) {
      const keyframes = frames(clone);
      // Fully visible where it was, nothing clipped until it reaches the heading.
      expect(keyframes[0]).toEqual({ opacity: 1, y: 0, clip: 0 });
      expect(keyframes.at(-1)).toEqual({ opacity: 0, y: -2 * ROW_HEIGHT, clip: ROW_HEIGHT });
    }
  });

  it("reveals a group without compressing its rows and reverses interrupted closes", () => {
    using mounted = mountList();
    for (const node of mounted.members) node.remove();
    mounted.head.firstElementChild!.setAttribute("aria-expanded", "false");
    mounted.motion.update(false);

    const members = [member("t1"), member("t2")];
    mounted.after.before(...members);
    mounted.head.firstElementChild!.setAttribute("aria-expanded", "true");
    mounted.motion.update(true);

    for (const node of members) {
      const keyframes = frames(node);
      expect(keyframes[0]).toEqual({ opacity: 0, y: -2 * ROW_HEIGHT, clip: ROW_HEIGHT });
      expect(keyframes.at(-1)).toEqual({ opacity: 1, y: 0, clip: 0 });
    }
    // The row below slides down by the space the group opened, as before.
    expect(frames(mounted.after)[0]!.y).toBe(-2 * ROW_HEIGHT);
    for (const animation of mounted.list.getAnimations({ subtree: true })) animation.finish();
    for (const node of members) node.remove();
    mounted.head.firstElementChild!.setAttribute("aria-expanded", "false");
    mounted.motion.update(true);
    for (const animation of mounted.list.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = 60;
    }
    const clones = [...mounted.list.querySelectorAll<HTMLElement>('[aria-hidden="true"]')];
    const before = clones.map((node) => ({
      top: node.getBoundingClientRect().top,
      opacity: Number(getComputedStyle(node).opacity),
    }));
    const reopened = [member("t1"), member("t2")];
    mounted.after.before(...reopened);
    mounted.head.firstElementChild!.setAttribute("aria-expanded", "true");
    mounted.motion.update(true);
    expect(mounted.list.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0);
    reopened.forEach((node, index) => {
      expect(node.getBoundingClientRect().top).toBeCloseTo(before[index]!.top, 3);
      expect(frames(node)[0]!.opacity).toBeCloseTo(before[index]!.opacity, 2);
      expect(frames(node).at(-1)!.opacity).toBe(1);
    });
    for (const time of [0, 20, 50, 100, 150, 200]) {
      for (const animation of mounted.list.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = time;
      }
      const rects = reopened.map((node) => node.getBoundingClientRect());
      expect(rects[1]!.top - rects[0]!.bottom).toBeCloseTo(0, 3);
      for (const node of reopened) {
        const clip = Number.parseFloat(getComputedStyle(node).clipPath.slice(6));
        if (clip < ROW_HEIGHT) {
          expect(node.getBoundingClientRect().top + clip).toBeGreaterThanOrEqual(
            mounted.head.getBoundingClientRect().bottom - 0.01,
          );
        }
      }
    }
    // Reversing a mid-flight open closes from the visible rows' current position and opacity.
    for (const animation of mounted.list.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = 60;
    }
    const midOpen = reopened.map((node) => ({
      top: node.getBoundingClientRect().top,
      opacity: Number(getComputedStyle(node).opacity),
    }));
    for (const node of reopened) node.remove();
    mounted.head.firstElementChild!.setAttribute("aria-expanded", "false");
    mounted.motion.update(true);
    const reclosing = [...mounted.list.querySelectorAll<HTMLElement>('[aria-hidden="true"]')];
    expect(reclosing).toHaveLength(2);
    reclosing.forEach((clone, index) => {
      expect(clone.getBoundingClientRect().top).toBeCloseTo(midOpen[index]!.top, 3);
      expect(frames(clone)[0]!.opacity).toBeCloseTo(midOpen[index]!.opacity, 2);
      expect(frames(clone).at(-1)!.opacity).toBe(0);
    });
  });

  it("clips collapsing rows against a moving heading when a row above changes height", () => {
    using mounted = mountList();
    const spacer = row(ROW_HEIGHT, { "data-sidebar-row": "t0" });
    mounted.head.before(spacer);
    mounted.motion.update(false);

    // Removing the row above moves the heading up while the group collapses in the same pass.
    spacer.remove();
    for (const node of mounted.members) node.remove();
    mounted.head.firstElementChild!.setAttribute("aria-expanded", "false");
    mounted.motion.update(true);

    const clones = [...mounted.list.querySelectorAll<HTMLElement>('[aria-hidden="true"]')].filter(
      (node) => node.querySelector(`[data-sidebar-parent="${GROUP}"]`) !== null,
    );
    expect(clones).toHaveLength(2);
    for (const time of [0, 40, 100, 160, 200]) {
      for (const animation of mounted.list.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = time;
      }
      const headBottom = mounted.head.getBoundingClientRect().bottom;
      for (const clone of clones) {
        const clip = Number.parseFloat(getComputedStyle(clone).clipPath.slice(6));
        if (clip < ROW_HEIGHT) {
          expect(clone.getBoundingClientRect().top + clip).toBeGreaterThanOrEqual(headBottom - 0.5);
        }
      }
    }
  });

  it("keeps the plain fade for rows outside a group", () => {
    using mounted = mountList();
    mounted.after.remove();
    mounted.motion.update(true);
    const clone = [...mounted.list.children].find((node) => node.getAttribute("aria-hidden"))!;
    const keyframes = frames(clone);
    expect(keyframes).toHaveLength(2);
    expect(keyframes.every((frame) => frame.clip === null)).toBe(true);
  });
});
