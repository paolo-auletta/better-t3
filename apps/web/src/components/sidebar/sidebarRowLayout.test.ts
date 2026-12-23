import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_SIDEBAR_ROW_LAYOUT,
  groupedCardRowLayout,
  isDefaultSidebarRowLayout,
  moveSidebarRowToken,
  resolveSidebarRowLayout,
  storedSidebarRowLayout,
  type SidebarRowLayout,
} from "./sidebarRowLayout";

const ids = (layout: SidebarRowLayout) =>
  [layout.top, layout.middle, layout.bottom].map((line) => line.map((token) => token.id));

describe("two-line sidebar rows", () => {
  it("puts the title and time above the project by default", () => {
    expect(ids(DEFAULT_SIDEBAR_ROW_LAYOUT)[0]).toEqual(["title", "time"]);
    expect(ids(DEFAULT_SIDEBAR_ROW_LAYOUT)[1]?.slice(0, 2)).toEqual(["projectIcon", "projectName"]);
    expect(isDefaultSidebarRowLayout(DEFAULT_SIDEBAR_ROW_LAYOUT)).toBe(true);
    expect(storedSidebarRowLayout(DEFAULT_SIDEBAR_ROW_LAYOUT)).toEqual({});
  });

  it("folds a three-line arrangement into two and keeps what it hides", () => {
    const layout = resolveSidebarRowLayout({
      top: ["projectIcon", "projectName", "spacer", "time"],
      middle: ["title:truncate"],
      bottom: ["pullRequest", "issues", "spacer", "terminals", "subagents", "agents"],
      hidden: ["branch:wide", "environment:wide"],
      keep: ["middle", "bottom"],
    });
    expect(ids(layout)).toEqual([
      ["title", "time"],
      [
        "projectIcon",
        "projectName",
        "spacer",
        "pullRequest",
        "issues",
        "terminals",
        "subagents",
        "agents",
      ],
      [],
    ]);
    expect(layout.hidden.map((token) => token.id)).toEqual(["branch", "environment"]);
    expect(groupedCardRowLayout(layout)).toBe(layout);
  });

  it("keeps the project on top once someone arranges it there in this frontend", () => {
    const moved = moveSidebarRowToken(
      moveSidebarRowToken(DEFAULT_SIDEBAR_ROW_LAYOUT, "projectName", "top", 0),
      "title",
      "middle",
      0,
    );
    expect(ids(resolveSidebarRowLayout(storedSidebarRowLayout(moved)))).toEqual(ids(moved));
  });
});
