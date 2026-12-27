import { useEffect, type RefObject } from "react";

const STEPS: Partial<Record<string, number>> = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 };

function moveFocus(event: KeyboardEvent, list: HTMLElement) {
  if (event.defaultPrevented || event.isComposing) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const step = STEPS[event.key];
  const target = event.target;
  if (step === undefined || !(target instanceof HTMLElement)) return;
  const inSearch = target instanceof HTMLInputElement && list.contains(target);
  const row = list.contains(target) ? target.closest("[data-work-row]") : null;
  const onPage =
    target === document.body ||
    target === list ||
    (list.contains(target) && target.matches("[data-workspace-focus-default]"));
  if (inSearch ? event.key !== "ArrowDown" : row === null && !onPage) return;
  const rows = [...list.querySelectorAll<HTMLElement>("[data-work-row]")];
  const from = row ?? (inSearch ? null : list.querySelector("[data-work-row][aria-current=true]"));
  const at = rows.findIndex((candidate) => candidate === from);
  const next = rows[Math.max(0, Math.min(rows.length - 1, at + step))];
  if (next === undefined) return;
  event.preventDefault();
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: "nearest" });
}

/**
 * Arrows and J/K move between the rows of a list page, also when nothing on it has focus, and Down
 * leaves its search for the first row. Enter opens a row, which is an ordinary button.
 */
export function useWorkListKeys(listRef: RefObject<HTMLElement | null>) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- document keydown listener, since a page just opened has no focused element inside the list
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const list = listRef.current;
      if (list !== null && !list.inert) moveFocus(event, list);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [listRef]);
}
