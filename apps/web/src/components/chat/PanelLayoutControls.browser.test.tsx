import { EnvironmentId, type ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { AppAtomRegistryProvider, appAtomRegistry } from "../../rpc/atomRegistry";

const shells = vi.hoisted(() => ({ atom: null as unknown }));

vi.mock(import("../../state/threads"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  shells.atom = Atom.make<ReadonlyArray<unknown>>([]).pipe(Atom.keepAlive);
  return {
    ...actual,
    environmentThreadShells: {
      ...actual.environmentThreadShells,
      quietThreadShellsAtom: shells.atom as never,
    },
  };
});

import { PanelLayoutControls, type PanelLayoutControlsProps } from "./PanelLayoutControls";

const ENVIRONMENT = EnvironmentId.make("environment-panel-badge");
const PARENT: ScopedThreadRef = { environmentId: ENVIRONMENT, threadId: ThreadId.make("parent") };

function shell(
  id: string,
  parentThreadId: string | null,
  extra: { completedAt?: string; hasPendingApprovals?: boolean } = {},
) {
  return {
    environmentId: ENVIRONMENT,
    id: ThreadId.make(id),
    archivedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    lineage: { parentThreadId, sideChat: parentThreadId !== null },
    lastVisitedAt: "2026-01-01T00:00:00.000Z",
    latestRun: extra.completedAt ? { status: "completed", completedAt: extra.completedAt } : null,
    hasPendingApprovals: extra.hasPendingApprovals ?? false,
    hasPendingUserInput: false,
    runtime: null,
  };
}

const props = (threadPanelOpen: boolean): PanelLayoutControlsProps => ({
  terminalAvailable: true,
  terminalOpen: false,
  terminalShortcutLabel: null,
  threadPanelOpen,
  threadPanelPresentation: "inline",
  threadPanelShortcutLabel: null,
  threadPanelAttentionRef: PARENT,
  rightPanelAvailable: true,
  rightPanelOpen: false,
  rightPanelShortcutLabel: null,
  onToggleTerminal: () => {},
  onToggleThreadPanel: () => {},
  onToggleRightPanel: () => {},
});

it("counts this thread's side chats and subagents on the closed thread details toggle", async () => {
  const quietShells = shells.atom as Atom.Writable<ReadonlyArray<unknown>>;
  appAtomRegistry.set(quietShells, [
    shell("side-chat", PARENT.threadId, { completedAt: "2026-01-02T00:00:00.000Z" }),
    shell("subagent", PARENT.threadId, { hasPendingApprovals: true }),
    // Seen since it finished, another thread's child, and the thread itself stay out.
    shell("seen", PARENT.threadId, { completedAt: "2025-12-31T00:00:00.000Z" }),
    shell("elsewhere", "other-parent", { completedAt: "2026-01-02T00:00:00.000Z" }),
    shell(PARENT.threadId, null, { completedAt: "2026-01-02T00:00:00.000Z" }),
  ]);

  await using screen = await render(
    <AppAtomRegistryProvider>
      <PanelLayoutControls {...props(false)} />
    </AppAtomRegistryProvider>,
  );
  const badge = () => document.querySelector("[data-sidebar-attention]");
  await expect.poll(() => badge()?.textContent).toBe("2");
  // The most urgent kind sets the color.
  expect(badge()?.getAttribute("data-sidebar-attention")).toBe("approval");
  expect(
    document.querySelector("[data-thread-panel-toggle] button")?.getAttribute("aria-label"),
  ).toContain("1 finished");

  await screen.rerender(
    <AppAtomRegistryProvider>
      <PanelLayoutControls {...props(true)} />
    </AppAtomRegistryProvider>,
  );
  await expect.poll(() => badge()).toBeNull();
});
