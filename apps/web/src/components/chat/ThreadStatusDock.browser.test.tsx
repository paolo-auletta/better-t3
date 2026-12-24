import { EnvironmentId, RunId } from "@t3tools/contracts/baseSchemas";
import { type ComponentProps, useState } from "react";
import { createPortal } from "react-dom";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { ComposerSpeechStatus } from "./ComposerSpeechButton";
import { ThreadStatusDock } from "./ThreadStatusDock";

type SpeechState = ComponentProps<typeof ComposerSpeechStatus>["state"];

const IDLE = { phase: "idle", error: null, errorAction: null } as SpeechState;
const speech = (state: Partial<SpeechState>) => ({ ...IDLE, ...state }) as SpeechState;
const actions = {
  onStart: vi.fn(),
  onCancel: vi.fn(),
  onCancelDownload: vi.fn(),
  onSkipPostProcessing: vi.fn(),
};

const WORKING = {
  working: true,
  label: null,
  startedAt: null,
  completed: false,
  runId: null,
  workspaceRoot: undefined,
  agents: [],
  changes: null,
  onAgents: vi.fn(),
  onChanges: undefined,
};

function Dock({ state, working = true }: { state: SpeechState; working?: boolean }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return (
    <div className="w-150 p-4">
      <ThreadStatusDock
        environmentId={EnvironmentId.make("local")}
        threadRef={null}
        questionHostRef={() => {}}
        noticeHostRef={() => {}}
        speechHostRef={setHost}
        hasQuestion={false}
        approvals={[]}
        respondingRequestIds={[]}
        canOperateThread
        onRespondToApproval={async () => {}}
        onOpenThread={() => {}}
        activity={working ? WORKING : null}
        scroll={null}
      />
      {host
        ? createPortal(
            <ComposerSpeechStatus
              ownerKey="draft"
              working={working}
              state={state}
              download={null}
              {...actions}
            />,
            host,
          )
        : null}
    </div>
  );
}

it("dictation takes the working pill's place, then gives it back", async () => {
  await using screen = await render(<Dock state={IDLE} />);
  const working = page.getByText("Working");
  await expect.element(working).toBeVisible();

  for (const phase of ["recording", "transcribing", "post-processing"] as const) {
    await screen.rerender(<Dock state={speech({ phase })} />);
    await expect.element(working).not.toBeVisible();
    expect(screen.container.querySelector(`[data-dock-speech="${phase}"]`)).not.toBeNull();
  }

  await screen.rerender(<Dock state={IDLE} />);
  await expect.element(working).toBeVisible();
});

it("a failed transcript says why in the pill and can be dismissed", async () => {
  await using screen = await render(
    <Dock working={false} state={speech({ phase: "error", error: "The microphone is in use" })} />,
  );
  await expect
    .element(screen.getByRole("status", { name: "The microphone is in use" }))
    .toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: /dismiss|cancel/i }));
  expect(actions.onCancel).toHaveBeenCalled();
});

it("one frame holds the working state, its details and the way back to the end", async () => {
  const onScroll = vi.fn();
  const activity = {
    ...WORKING,
    runId: RunId.make("run-1"),
    changes: {
      rootFiles: [],
      repositories: [],
      totals: { count: 3, additions: 12, deletions: 4 },
    },
  };
  const dock = (props: Partial<ComponentProps<typeof ThreadStatusDock>>) => (
    <div className="flex h-100 w-150 items-end">
      <div className="w-full">
        <ThreadStatusDock
          environmentId={EnvironmentId.make("local")}
          threadRef={null}
          questionHostRef={() => {}}
          noticeHostRef={() => {}}
          speechHostRef={() => {}}
          hasQuestion={false}
          approvals={[]}
          respondingRequestIds={[]}
          canOperateThread
          onRespondToApproval={async () => {}}
          onOpenThread={() => {}}
          activity={activity}
          scroll={null}
          {...props}
        />
      </div>
    </div>
  );
  await using screen = await render(dock({}));
  const frame = screen.container.querySelector<HTMLElement>('[data-activity="frame"]')!;
  const pill = screen.getByRole("button", { name: "Working" });
  await expect.element(pill).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => frame.offsetHeight).toBe(32);

  await pill.click();
  await expect.element(screen.getByText("3 files changed")).toBeVisible();
  await expect.poll(() => frame.offsetHeight).toBeGreaterThan(60);
  await userEvent.click(document.body, { position: { x: 5, y: 5 } });
  await expect.poll(() => frame.offsetHeight).toBe(32);

  await screen.rerender(dock({ scroll: { summary: null, onClick: onScroll } }));
  await userEvent.click(screen.getByRole("button", { name: "Scroll to end" }));
  expect(onScroll).toHaveBeenCalledOnce();

  await screen.rerender(dock({ activity: { ...activity, working: false, completed: true } }));
  await expect.element(screen.getByRole("button", { name: /3 files changed/ })).toBeVisible();

  await screen.rerender(dock({ activity: null }));
  await expect.element(frame).not.toBeVisible();
  expect(screen.container.querySelector('[data-activity="frame"]')).toBe(frame);
});
