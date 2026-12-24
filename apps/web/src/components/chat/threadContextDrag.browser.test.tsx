import { memo, useRef } from "react";
import { describe, expect, it } from "vite-plus/test";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { act, render } from "../../../test/render";
import {
  listDragGhost,
  THREAD_CONTEXT_DROP_EVENT,
  dropThreadContext,
  endThreadContextDrag,
  moveThreadContextDrag,
  threadContextDropTargetProps,
  threadContextDropZoneProps,
  useThreadContextDrop,
  useThreadContextDragGhost,
} from "./threadContextDrag";

const ENVIRONMENT_ID = "environment-local" as EnvironmentId;

// ChatComposer is memoized and reused across thread navigation; each render's
// drop callback must write into the draft of the thread it last rendered.
const ComposerDropTarget = memo(function ComposerDropTarget({
  draftKey,
  drafts,
}: {
  draftKey: string;
  drafts: Map<string, Array<ThreadId>>;
}) {
  const targetRef = useRef<HTMLDivElement | null>(null);
  useThreadContextDrop(targetRef, ENVIRONMENT_ID, draftKey, (refs, isActive) => {
    if (!isActive()) return;
    drafts.get(draftKey)?.push(...refs.map((ref) => ref.threadId));
  });
  return <div data-drop-target ref={targetRef} />;
});

describe("useThreadContextDrop", () => {
  it("drops into the last rendered thread's draft when the memoized target is reused", async () => {
    const drafts = new Map<string, Array<ThreadId>>([
      ["thread-a", []],
      ["thread-b", []],
    ]);

    await using screen = await render(<ComposerDropTarget draftKey="thread-a" drafts={drafts} />);
    await screen.rerender(<ComposerDropTarget draftKey="thread-b" drafts={drafts} />);

    const dropped: ScopedThreadRef = {
      environmentId: ENVIRONMENT_ID,
      threadId: "thread-dropped" as ThreadId,
    };
    const target = screen.container.querySelector("[data-drop-target]");
    expect(target).not.toBeNull();
    await act(() => {
      target!.dispatchEvent(new CustomEvent(THREAD_CONTEXT_DROP_EVENT, { detail: [dropped] }));
    });

    expect(drafts.get("thread-b")).toEqual(["thread-dropped"]);
    expect(drafts.get("thread-a")).toEqual([]);
  });
});

describe("thread context drop zones", () => {
  const dropped: ScopedThreadRef = {
    environmentId: ENVIRONMENT_ID,
    threadId: "thread-dropped" as ThreadId,
  };
  const centerOf = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  it("hands a drop anywhere in the zone to the target inside it, and marks the zone", async () => {
    await using screen = await render(
      <div {...threadContextDropZoneProps()} data-zone style={{ height: 300 }}>
        <div data-timeline style={{ height: 200 }} />
        <form {...threadContextDropTargetProps()} data-composer style={{ height: 50 }} />
      </div>,
    );
    const zone = screen.container.querySelector("[data-zone]")!;
    const composer = screen.container.querySelector("[data-composer]")!;
    const received: Array<unknown> = [];
    composer.addEventListener(THREAD_CONTEXT_DROP_EVENT, (event) =>
      received.push((event as CustomEvent).detail),
    );
    const point = centerOf(screen.container.querySelector("[data-timeline]")!);

    moveThreadContextDrag(point, { title: "Thread", count: 1 });
    expect(zone.hasAttribute("data-thread-context-over")).toBe(true);
    expect(composer.hasAttribute("data-thread-context-over")).toBe(true);

    expect(dropThreadContext(point, [dropped])).toBe(true);
    endThreadContextDrag();
    expect(received).toEqual([[dropped]]);
    expect(zone.hasAttribute("data-thread-context-over")).toBe(false);
  });

  it("ignores a zone with no target, so no overlay promises a drop", async () => {
    await using screen = await render(
      <div {...threadContextDropZoneProps()} data-zone style={{ height: 200 }} />,
    );
    const zone = screen.container.querySelector("[data-zone]")!;
    const point = centerOf(zone);

    moveThreadContextDrag(point, { title: "Thread", count: 1 });
    expect(zone.hasAttribute("data-thread-context-over")).toBe(false);
    expect(dropThreadContext(point, [dropped])).toBe(false);
    endThreadContextDrag();
  });
});

describe("list drag ghost", () => {
  function Ghost() {
    return <p data-ghost>{useThreadContextDragGhost()?.title ?? "none"}</p>;
  }
  it("shows only while the lifted row is not under the pointer", async () => {
    await using screen = await render(<Ghost />);
    const move = (under: boolean) =>
      listDragGhost.move(
        { x: 5, y: 5 },
        () => under,
        () => ({ title: "Thread", count: 1 }),
      );
    const shown = () => screen.container.querySelector("[data-ghost]")!.textContent;
    await act(() => move(false));
    await expect.poll(shown).toBe("Thread");
    await act(() => move(true));
    expect(shown()).toBe("none");
    listDragGhost.stop();
  });
});
