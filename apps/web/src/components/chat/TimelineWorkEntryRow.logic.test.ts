import { expect, it } from "vite-plus/test";
import { liveThoughtTail } from "./TimelineWorkEntryRow.logic";

it("shows the paragraph a thought is on", () => {
  expect(liveThoughtTail("")).toBe("");
  expect(liveThoughtTail("**Reading the code**\n\n")).toBe("**Reading the code**");
  expect(liveThoughtTail("**Reading the code**\n\nThe list starts\nin the sidebar")).toBe(
    "The list starts\nin the sidebar",
  );
});

it("keeps the newest words of a long paragraph", () => {
  const tail = liveThoughtTail(`${"earlier ".repeat(400)}newest words`);
  expect(tail.length).toBeLessThanOrEqual(1200);
  expect(tail).toMatch(/^earlier .*newest words$/u);
});
