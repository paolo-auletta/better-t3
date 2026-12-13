import { describe, expect, it } from "vite-plus/test";

import { usageEscapeCloses, windowOptionForDigit } from "./usageShortcuts.ts";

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

describe("usageEscapeCloses", () => {
  const escape = (modifiers: Partial<Record<string, boolean>> = {}) =>
    ({ ...press("Escape", "Escape", modifiers), target: null }) as unknown as KeyboardEvent;
  const page = (overlayOpen: boolean) =>
    ({ querySelector: () => (overlayOpen ? {} : null) }) as unknown as ParentNode;

  it("closes the page on a bare Escape", () => {
    expect(usageEscapeCloses(escape(), page(false))).toBe(true);
  });

  it("leaves Escape to an open menu, popover or dialog", () => {
    expect(usageEscapeCloses(escape(), page(true))).toBe(false);
  });

  it("ignores other keys and modified Escape", () => {
    expect(usageEscapeCloses(escape({ shiftKey: true }), page(false))).toBe(false);
    expect(
      usageEscapeCloses(
        { ...press("q", "KeyQ"), target: null } as unknown as KeyboardEvent,
        page(false),
      ),
    ).toBe(false);
  });
});
