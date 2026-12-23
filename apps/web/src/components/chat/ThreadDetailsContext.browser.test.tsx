import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { ThreadDetailsContext } from "./ThreadDetailsUsage";

const usage = {
  usedTokens: 32_000,
  maxTokens: 200_000,
  usedPercentage: 16,
  updatedAt: "2026-12-23T00:00:00.000Z",
} as ContextWindowSnapshot;

it("offers to compact the context only while the thread can be compacted", async () => {
  const onCompact = vi.fn();
  await using screen = await render(<ThreadDetailsContext usage={usage} onCompact={onCompact} />);
  await expect.element(screen.getByText("16%", { exact: true })).toBeVisible();
  await screen.getByRole("button", { name: "Compact context" }).click();
  expect(onCompact).toHaveBeenCalledOnce();

  await screen.rerender(<ThreadDetailsContext usage={usage} />);
  await expect
    .element(screen.getByRole("button", { name: "Compact context" }))
    .not.toBeInTheDocument();
});
