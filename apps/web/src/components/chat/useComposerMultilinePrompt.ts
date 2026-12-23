import { useRef, useState } from "react";
import { observeResize } from "../../lib/observeResize";

/** Room a one-line prompt must leave before a stacked composer returns to one row. */
const INLINE_RETURN_SLACK_PX = 12;

function outerWidth(element: HTMLElement): number {
  const style = getComputedStyle(element);
  return (
    element.offsetWidth +
    Number.parseFloat(style.marginInlineStart) +
    Number.parseFloat(style.marginInlineEnd)
  );
}

function measureComposerMultilinePrompt(body: HTMLElement, wasMultiline: boolean): boolean | null {
  const editor = body.querySelector<HTMLElement>('[data-testid="composer-editor"]');
  const row = body.parentElement;
  if (!editor || !row || editor.clientWidth === 0) return null;

  const range = body.ownerDocument.createRange();
  range.selectNodeContents(editor);
  const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight);
  if (range.getBoundingClientRect().height > lineHeight * 1.5) return true;
  if (!wasMultiline) return false;

  // Stacked, the editor is wider than it would be beside the buttons, so a prompt that fits one
  // line here may still wrap there. Compare it with the width it would get back.
  const paragraph = editor.firstElementChild ?? editor;
  range.selectNodeContents(paragraph);
  const rowStyle = getComputedStyle(row);
  const bodyStyle = getComputedStyle(body);
  const besideWidth = Array.from(row.querySelectorAll<HTMLElement>("[data-composer-beside]"))
    .map(outerWidth)
    .reduce((total, width) => total + width, 0);
  const inlineWidth =
    row.clientWidth -
    Number.parseFloat(rowStyle.paddingInlineStart) -
    Number.parseFloat(rowStyle.paddingInlineEnd) -
    Number.parseFloat(bodyStyle.paddingInlineStart) -
    Number.parseFloat(bodyStyle.paddingInlineEnd) -
    besideWidth;
  return range.getBoundingClientRect().width > inlineWidth - INLINE_RETURN_SLACK_PX;
}

/**
 * Whether the prompt needs more than the one line beside the composer's buttons, and the ref
 * callback that measures it on the composer body.
 */
export function useComposerMultilinePrompt(): readonly [
  boolean,
  (body: HTMLElement | null) => (() => void) | undefined,
] {
  const [isMultiline, setIsMultiline] = useState(false);
  const measuredMultiline = useRef(false);
  const observeBody = (body: HTMLElement | null) => {
    if (!body) return;
    // Measuring reads layout, so one measurement per frame runs after all of the frame's DOM
    // writes instead of forcing a layout after each mutation.
    let frame: number | null = null;
    const measure = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const next = measureComposerMultilinePrompt(body, measuredMultiline.current);
        if (next === null || next === measuredMultiline.current) return;
        measuredMultiline.current = next;
        setIsMultiline(next);
      });
    };
    measure();
    const editor = body.querySelector<HTMLElement>('[data-testid="composer-editor"]');
    const stopObserving = observeResize(editor ? [body, editor] : body, measure);
    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(body, { childList: true, characterData: true, subtree: true });
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      stopObserving();
      mutationObserver.disconnect();
    };
  };
  return [isMultiline, observeBody] as const;
}
