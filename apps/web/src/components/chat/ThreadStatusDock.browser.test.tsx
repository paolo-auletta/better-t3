import { EnvironmentId } from "@t3tools/contracts";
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
        activity={working ? { kind: "working", label: null, startedAt: null } : null}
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
