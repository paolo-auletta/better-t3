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
  const head = row(HEADING_HEIGHT, { "data-sidebar-row": GROUP });
  const members = [member("t1"), member("t2")];
  const after = row(ROW_HEIGHT, { "data-sidebar-row": "t3" });
  list.append(head, ...members, after);
  const motion = createSidebarListMotion(list);
  motion.update(false);
  return {
    list,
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
  it("folds a collapsing group's rows up under its heading", () => {
    using mounted = mountList();
    for (const node of mounted.members) node.remove();
    mounted.motion.update(true);

    const clones = [...mounted.list.children].filter((node) => node.getAttribute("aria-hidden"));
    expect(clones).toHaveLength(2);
    for (const [index, clone] of clones.entries()) {
      const top = HEADING_HEIGHT + index * ROW_HEIGHT;
      const keyframes = frames(clone);
      // Fully visible where it was, nothing clipped until it reaches the heading.
      expect(keyframes[0]).toEqual({ opacity: 1, y: 0, clip: 0 });
      // Ends at the heading, faded, with the part above the heading's bottom edge clipped.
      expect(keyframes.at(-1)).toEqual({ opacity: 0, y: -top, clip: HEADING_HEIGHT });
    }
  });

  it("unfolds an expanding group's rows from under its heading", () => {
    using mounted = mountList();
    for (const node of mounted.members) node.remove();
    mounted.motion.update(false);

    const members = [member("t1"), member("t2")];
    mounted.after.before(...members);
    mounted.motion.update(true);

    for (const [index, node] of members.entries()) {
      const top = HEADING_HEIGHT + index * ROW_HEIGHT;
      const keyframes = frames(node);
      expect(keyframes[0]).toEqual({ opacity: 0, y: -top, clip: HEADING_HEIGHT });
      expect(keyframes.at(-1)).toEqual({ opacity: 1, y: 0, clip: 0 });
    }
    // The row below slides down by the space the group opened, as before.
    expect(frames(mounted.after)[0]!.y).toBe(-2 * ROW_HEIGHT);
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
