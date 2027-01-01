import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";

import { useComposerDraftStore } from "~/composerDraftStore";
import { deliverComment, deliverDrawing, type DeliverySource } from "./annotationDelivery";
import { GuestPage } from "./guestPage";
import { PAGE_FRAME, type BoxMark } from "./marks";

const view = { width: 300, height: 200 };
const cover = (id: number, y: number): BoxMark => ({
  kind: "cover",
  id,
  frame: PAGE_FRAME,
  color: "#000000",
  width: 0,
  box: { x: 20, y, width: 120, height: 60 },
});

/** A frame stands in for the web page, so the injected script really runs in it. */
async function openPage(threadId: string) {
  const stack = new AsyncDisposableStack();
  const frame = document.createElement("iframe");
  frame.style.cssText = `width:${view.width}px;height:${view.height}px;border:0`;
  const html = '<body style="margin:0;height:2000px;background:red"></body>';
  const load = async () => {
    const loaded = new Promise((resolve) =>
      frame.addEventListener("load", resolve, { once: true }),
    );
    frame.srcdoc = html;
    await loaded;
  };
  const loaded = load();
  document.body.append(frame);
  stack.defer(() => frame.remove());
  await loaded;
  const inPage = () => frame.contentWindow as typeof window;
  const guest = document.createElement("webview");
  const run = vi.fn(async (script: string): Promise<unknown> => inPage().eval(script));
  guest.executeJavaScript = run as typeof guest.executeJavaScript;
  const red = await new Promise<Blob>((resolve) => {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, view);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "red";
    context.fillRect(0, 0, view.width, view.height);
    canvas.toBlob((blob) => resolve(blob!));
  });
  const shoot = vi.fn(async () => red);
  const guestPage = await GuestPage.open(guest, shoot);
  stack.defer(() => guestPage.dispose());
  const target = { environmentId: EnvironmentId.make("local"), threadId: ThreadId.make(threadId) };
  const source: DeliverySource = {
    destination: { target, environmentId: target.environmentId },
    page: guestPage,
    file: () => Promise.reject(new Error("A web page is photographed")),
    marksOnly: false,
    sourceName: "https://example.com/",
    location: undefined,
    view,
    scale: 1,
    onStill: () => {},
  };
  const added = () =>
    useComposerDraftStore.getState().getComposerDraft(target)?.previewAnnotations ?? [];
  return { stack, inPage, load, run, shoot, source, added };
}
type Page = Awaited<ReturnType<typeof openPage>>;

const overlay = ({ inPage }: Page) => inPage().document.querySelector<HTMLElement>("[popover]")!;
const during = (page: Page, change: () => unknown) => {
  const shot = page.shoot.getMockImplementation()!;
  page.shoot.mockImplementation(async () => {
    await change();
    return shot();
  });
};

describe("annotation delivery from a web page", () => {
  it("never adds a picture whose cover the page did not confirm", async () => {
    const failures: Record<string, (page: Page) => void> = {
      "the page rejects the marks": (page) => {
        const run = page.run.getMockImplementation()!;
        page.run.mockImplementation(async (script) => {
          if (script.includes("sync(")) throw new Error("The page is gone");
          return run(script);
        });
      },
      "the page takes the marks away": (page) => during(page, () => overlay(page).remove()),
      "the page reloads": (page) => during(page, page.load),
      "the page keeps scrolling": (page) => during(page, () => page.inPage().scrollBy(0, 5)),
    };
    for (const [name, fail] of Object.entries(failures)) {
      const page = await openPage(`uncovered: ${name}`);
      await using _stack = page.stack;
      fail(page);
      const marks = [cover(1, 20)];
      expect(await deliverDrawing(page.source, marks, new Map(), () => {}), name).toEqual({
        status: "failed",
      });
      expect(
        await deliverComment(page.source, marks, {
          region: { ...marks[0]!, id: "comment", label: null },
          text: "Look",
          send: true,
        }),
        name,
      ).toEqual({ status: "failed" });
      expect(page.added(), name).toEqual([]);
    }
  });

  it("adds every cover once the page holds still, over as many views as it takes", async () => {
    const page = await openPage("covered");
    await using _stack = page.stack;
    // The first shot is only shown while the page scrolls; the one after it is a picture.
    let shots = 0;
    during(page, () => {
      shots += 1;
      if (shots === 2) page.inPage().scrollBy(0, 5);
    });
    const marks = [cover(1, 20), cover(2, 1200)];
    const settled = vi.fn();
    expect(await deliverDrawing(page.source, marks, new Map(), settled)).toEqual({
      status: "added",
    });
    expect(settled.mock.calls.flatMap(([shown]) => shown)).toEqual(marks);
    expect(page.added()).toHaveLength(settled.mock.calls.length);
    expect(page.inPage().scrollY).toBe(0);
  });
});
