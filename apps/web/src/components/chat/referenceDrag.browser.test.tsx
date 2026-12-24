import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useRef } from "react";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import {
  type DraggedReference,
  referenceDragProps,
  startReferenceDrag,
  useReferenceDrop,
} from "./referenceDrag";
import { threadContextDropTargetProps, threadContextDropZoneProps } from "./threadContextDrag";

const THREAD: DraggedReference = {
  type: "thread",
  environmentId: EnvironmentId.make("environment-local"),
  threadId: ThreadId.make("thread-side"),
  title: "Side chat",
};

function Chat(props: { received: Array<DraggedReference> }) {
  const formRef = useRef<HTMLFormElement | null>(null);
  useReferenceDrop(formRef, (reference) => props.received.push(reference));
  return (
    <>
      <button type="button" data-source="thread" {...referenceDragProps(THREAD)}>
        Side chat
      </button>
      <a data-source="issue" href="https://github.com/acme/app/issues/12">
        Crash on start
      </a>
      <a data-source="page" href="https://example.com/">
        A page
      </a>
      <div {...threadContextDropZoneProps()} data-zone>
        <p data-over>Messages</p>
        <form ref={formRef} {...threadContextDropTargetProps()} />
      </div>
    </>
  );
}

const fire = (element: Element, type: string, dataTransfer: DataTransfer) => {
  const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
  element.dispatchEvent(event);
  return event;
};

it("adds a dragged chat or issue to the message, dropped anywhere on the chat", async () => {
  using _drag = { [Symbol.dispose]: startReferenceDrag(document) };
  const received: Array<DraggedReference> = [];
  await using screen = await render(<Chat received={received} />);
  const find = (selector: string) => screen.container.querySelector(selector)!;
  const drag = (source: string) => {
    const transfer = new DataTransfer();
    fire(find(`[data-source=${source}]`), "dragstart", transfer);
    const over = fire(find("[data-over]"), "dragover", transfer);
    const marked = find("[data-zone]").hasAttribute("data-thread-context-over");
    fire(find("[data-over]"), "drop", transfer);
    return { taken: over.defaultPrevented, marked };
  };

  expect(drag("thread")).toEqual({ taken: true, marked: true });
  expect(drag("issue")).toEqual({ taken: true, marked: true });
  expect(drag("page")).toEqual({ taken: false, marked: false });
  expect(received).toEqual([
    THREAD,
    { type: "link", url: "https://github.com/acme/app/issues/12", title: "Crash on start" },
  ]);
  expect(find("[data-zone]").hasAttribute("data-thread-context-over")).toBe(false);
});
