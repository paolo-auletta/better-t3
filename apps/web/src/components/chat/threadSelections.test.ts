import { TurnItemId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { lastErrorHasRow } from "./threadSelections";

it("finds the row that already reports the thread's last error", () => {
  const row = (id: string, type: "error" | "assistant_message") => ({
    item: { id: TurnItemId.make(id), type },
  });
  const structure = { visibleTurnItems: [row("reply", "assistant_message"), row("fail", "error")] };
  expect(lastErrorHasRow(structure, "fail@2026-12-23T00:00:00.000Z")).toBe(true);
  expect(lastErrorHasRow(structure, "run-1@2026-12-23T00:00:00.000Z")).toBe(false);
  expect(lastErrorHasRow(structure, "reply@")).toBe(false);
  expect(lastErrorHasRow(structure, null)).toBe(false);
});
