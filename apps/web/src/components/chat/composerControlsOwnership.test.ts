import { describe, expect, it } from "vite-plus/test";

import { resolveComposerControlsOwnership } from "./composerControlsOwnership";

const base = {
  collapsed: false,
  measuredHiddenBlockCount: 0,
};

describe("resolveComposerControlsOwnership", () => {
  it("always names the mode in the tray and keeps its icon in the collapsed row", () => {
    expect(resolveComposerControlsOwnership(base).accessDisplay).toBe("label");
    expect(resolveComposerControlsOwnership({ ...base, collapsed: true }).accessDisplay).toBe(
      "icon",
    );
  });

  it("moves the mode, and its shortcut, to the overflow menu when it does not fit", () => {
    expect(
      resolveComposerControlsOwnership({ ...base, measuredHiddenBlockCount: 1 }),
    ).toMatchObject({ hiddenBlockIds: ["mode"], overflowShowsPermissions: true });
  });
});
