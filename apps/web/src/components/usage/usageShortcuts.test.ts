import { describe, expect, it } from "vite-plus/test";

import { windowOptionForDigit } from "./usageShortcuts.ts";

const press = (key: string, code: string, modifiers: Partial<Record<string, boolean>> = {}) => ({
  key,
  code,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

describe("windowOptionForDigit", () => {
  it("picks a period from a bare 1-4", () => {
    expect(windowOptionForDigit(press("1", "Digit1"))?.days).toBe(1);
    expect(windowOptionForDigit(press("4", "Digit4"))?.days).toBe(90);
    expect(windowOptionForDigit(press("3", "Numpad3"))?.days).toBe(30);
  });

  it("goes by key position on layouts that type a symbol there", () => {
    expect(windowOptionForDigit(press("é", "Digit2"))?.days).toBe(7);
  });

  it("ignores modified keys and other digits", () => {
    expect(windowOptionForDigit(press("1", "Digit1", { metaKey: true }))).toBeUndefined();
    expect(windowOptionForDigit(press("!", "Digit1", { shiftKey: true }))).toBeUndefined();
    expect(windowOptionForDigit(press("5", "Digit5"))).toBeUndefined();
  });
});
