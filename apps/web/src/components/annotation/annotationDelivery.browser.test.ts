import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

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
async function openPage(
  threadId: string,
  html = '<body style="margin:0;height:2000px;background:red"></body>',
) {
  const stack = new AsyncDisposableStack();
  const frame = document.createElement("iframe");
  frame.style.cssText = `width:${view.width}px;height:${view.height}px;border:0`;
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
  return { stack, frame, inPage, load, run, shoot, guestPage, source, added };
}
type Page = Awaited<ReturnType<typeof openPage>>;

const overlay = ({ inPage }: Page) => inPage().document.querySelector<HTMLElement>("[popover]")!;
const during = (page: Page, change: () => unknown, after?: () => unknown) => {
  const shot = page.shoot.getMockImplementation()!;
  page.shoot.mockImplementation(async () => {
    await change();
    const blob = await shot();
    after?.();
    return blob;
  });
};
/** Changes the page right after its \`nth\` answer to \`call\`. */
const changeAfter = (page: Page, call: string, nth: number, change: (page: Page) => unknown) => {
  const run = page.run.getMockImplementation()!;
  let calls = 0;
  page.run.mockImplementation((script) => {
    const answer = run(script);
    if (script.includes(call) && ++calls === nth) change(page);
    return answer;
  });
};

const FIXED_CARD =
  '<body style="margin:0;background:red"><div id="card" style="position:fixed;top:50px;left:20px;width:100px;height:100px;background:#00ff00"></div></body>';
const card = (page: Page) => page.inPage().document.getElementById("card")!;
const moveCard = (page: Page) => (card(page).style.left = "180px");
const [BLACK, RED] = ["0,0,0,255", "255,0,0,255"];

/** Takes real pictures, and covers all 100×100 of what is under \`point\`. */
async function coverFor(page: Page, point: { x: number; y: number }) {
  page.shoot.mockImplementation(async () => {
    const { left, top } = page.frame.getBoundingClientRect();
    const outer = window.frameElement?.getBoundingClientRect();
    const { data } = await cdp().send("Page.captureScreenshot", {
      format: "png",
      clip: { x: left + (outer?.left ?? 0), y: top + (outer?.top ?? 0), ...view, scale: 1 },
    });
    return (await fetch(`data:image/png;base64,${data}`)).blob();
  });
  const { frame } = (await page.guestPage.locate(point))!;
  const whole = { frame, box: { x: 0, y: 0, width: 100, height: 100 } };
  const spec = {
    id: "cover",
    frame,
    color: "#000000",
    path: "M0 0H100V100H0Z",
    fill: true,
    width: 0,
    opacity: 1,
  };
  return () => page.guestPage.capture([spec], [whole], [whole], null, () => {});
}
/** The colors in the picture at the middle of the cover, and right of it. */
const colors = ({ canvas }: { canvas: HTMLCanvasElement }) => {
  const scale = canvas.width / view.width;
  return [70, 230].map((x) =>
    [...canvas.getContext("2d")!.getImageData(x * scale, 100 * scale, 1, 1).data].join(),
  );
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

  it("never shows a fixed card its page moved out from under the cover", async () => {
    const moves: Record<string, { move: (page: Page) => void; shown: boolean }> = {
      "as the cover is drawn": {
        move: (page) => changeAfter(page, ".hold(", 1, moveCard),
        shown: true,
      },
      // The first answer only tells where the page is; the second is the one before the shot.
      "while the page confirms": {
        move: (page) => changeAfter(page, ".confirm(", 2, moveCard),
        shown: true,
      },
      "for each shot, and back": {
        move: (page) =>
          during(
            page,
            () => moveCard(page),
            () => (card(page).style.left = "20px"),
          ),
        shown: false,
      },
    };
    for (const [name, { move, shown }] of Object.entries(moves)) {
      const page = await openPage(`moved: ${name}`, FIXED_CARD);
      await using _stack = page.stack;
      const capture = await coverFor(page, { x: 65, y: 95 });
      expect(colors(await capture()), name).toEqual([BLACK, RED]);
      move(page);
      const moved = await capture().then(colors, () => null);
      expect(moved, name).toEqual(shown ? [RED, BLACK] : null);
    }
  });

  it("never shows a fixed card that grew out from under the cover", async () => {
    const grow = (page: Page) => (card(page).style.width = "260px");
    const grows: Record<string, (page: Page) => void> = {
      "as the cover is drawn": (page) => changeAfter(page, ".hold(", 1, grow),
      "while the page confirms": (page) => changeAfter(page, ".confirm(", 2, grow),
      "for each shot, and back": (page) =>
        during(
          page,
          () => grow(page),
          () => (card(page).style.width = "100px"),
        ),
    };
    for (const [name, change] of Object.entries(grows)) {
      // Its contents keep to the right edge, so they leave the cover as it grows.
      const page = await openPage(
        `grown: ${name}`,
        '<body style="margin:0;background:red"><div id="card" style="position:fixed;top:50px;left:20px;width:100px;height:100px"><div style="position:absolute;top:0;right:0;width:100px;height:100px;background:#00ff00"></div></div></body>',
      );
      await using _stack = page.stack;
      const capture = await coverFor(page, { x: 65, y: 95 });
      expect(colors(await capture()), name).toEqual([BLACK, RED]);
      change(page);
      expect(await capture().then(colors, () => null), name).toBeNull();
    }
  });

  it("never shows a dialog the page opened again above the cover", async () => {
    const reopen = (page: Page) => {
      const dialog = page.inPage().document.querySelector("dialog")!;
      dialog.close();
      dialog.showModal();
    };
    const reopens: Record<string, { change: (page: Page) => void; shown: boolean }> = {
      // Once is a failed try, and the next one puts the cover back on top.
      "as the cover is drawn": {
        change: (page) => changeAfter(page, ".hold(", 1, reopen),
        shown: true,
      },
      "while the page confirms": {
        change: (page) => changeAfter(page, ".confirm(", 2, reopen),
        shown: true,
      },
      "for each shot": { change: (page) => during(page, () => reopen(page)), shown: false },
    };
    for (const [name, { change, shown }] of Object.entries(reopens)) {
      const page = await openPage(
        `reopened: ${name}`,
        '<body style="margin:0;background:red"><style>dialog::backdrop{background:none}</style><dialog style="position:fixed;inset:auto;top:50px;left:20px;margin:0;padding:0;border:0;width:100px;height:100px;background:#00ff00"></dialog><script>document.querySelector("dialog").showModal()</script></body>',
      );
      await using _stack = page.stack;
      const capture = await coverFor(page, { x: 65, y: 95 });
      expect(colors(await capture()), name).toEqual([BLACK, RED]);
      change(page);
      expect(await capture().then(colors, () => null), name).toEqual(shown ? [BLACK, RED] : null);
    }
  });

  it("stops watching the page after a failed shot, and the retry works", async () => {
    const page = await openPage("failed shot");
    await using _stack = page.stack;
    const observe = vi.spyOn(page.inPage().ResizeObserver.prototype, "observe");
    const looksAfterwards = async () => {
      observe.mockClear();
      for (let frame = 0; frame < 4; frame += 1)
        await new Promise((resolve) => page.inPage().requestAnimationFrame(resolve));
      return observe.mock.calls.length;
    };
    const deliver = () => deliverDrawing(page.source, [cover(1, 20)], new Map(), () => {});
    page.shoot.mockRejectedValueOnce(new Error("No picture"));
    expect(await deliver()).toEqual({ status: "failed" });
    expect(observe).toHaveBeenCalled();
    expect(await looksAfterwards()).toBe(0);
    page.shoot.mockResolvedValueOnce(new Blob(["not a picture"]));
    expect(await deliver()).toEqual({ status: "failed" });
    expect(await looksAfterwards()).toBe(0);
    expect(await deliver()).toEqual({ status: "added" });
    expect(await looksAfterwards()).toBe(0);
  });
});
