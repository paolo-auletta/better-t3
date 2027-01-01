import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useComposerDraftStore } from "~/composerDraftStore";
import { MediaAnnotationContext } from "./MediaAnnotationContext";
import { lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { act, render } from "../../../test/render";
import { OwnerWindowContext } from "../../lib/ownerWindow";
import { isMacPlatform } from "~/lib/utils";
import { PortalContainerContext } from "../ui/portal-container";
import { ExpandedImageDialog } from "./ExpandedImageDialog";
import { ZoomableImage } from "./ZoomableImage";

describe("ExpandedImageDialog", () => {
  it("pairs a comment on a generated image with the marked pixels and original coordinates", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 320;
    const src = canvas.toDataURL();
    const target = {
      environmentId: EnvironmentId.make("local"),
      threadId: ThreadId.make("image-comment"),
    };
    const close = vi.fn();
    await using screen = await render(
      <MediaAnnotationContext value={{ target, environmentId: target.environmentId }}>
        <ExpandedImageDialog
          preview={{ images: [{ src, name: "generated.png" }], index: 0 }}
          onClose={close}
        />
      </MediaAnnotationContext>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Comment or draw" }));
    const overlay = screen.getByRole("application", { name: "Draw on generated.png" });
    await expect.element(overlay).toBeVisible();
    // Commenting comes first until drawing is chosen.
    await expect
      .element(screen.getByRole("button", { name: "Comment (C)" }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("d");
    const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const drag = async (x: number, y: number, dx: number, dy: number) => {
      const box = overlay.element().getBoundingClientRect();
      const mouse = (
        type: "mousePressed" | "mouseMoved" | "mouseReleased",
        left: number,
        top: number,
      ) =>
        cdp().send("Input.dispatchMouseEvent", {
          type,
          x: frame.left + box.left + (left * box.width) / 480,
          y: frame.top + box.top + (top * box.height) / 320,
          button: "left",
          buttons: type === "mouseReleased" ? 0 : 1,
          clickCount: 1,
        });
      await mouse("mousePressed", x, y);
      await mouse("mouseMoved", x + dx, y + dy);
      await mouse("mouseReleased", x + dx, y + dy);
    };
    await drag(60, 80, 120, 0);
    await userEvent.click(screen.getByRole("button", { name: /^Comment/ }));
    await drag(70, 55, 120, 60);
    const input = screen.getByRole("textbox", { name: "Region comment" });
    await expect.element(input).toBeVisible();
    await userEvent.fill(input, "Move this line");
    await drag(40, 40, 180, 80);
    await expect.element(input).toHaveValue("Move this line");
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByText("Comment 1 added to chat")).toBeInTheDocument();
    // The drawing stays, ready for the next comment.
    expect(overlay.element().querySelectorAll("svg[viewBox] > path").length).toBeGreaterThan(0);
    expect(close).not.toHaveBeenCalled();
    const draft = useComposerDraftStore.getState().getComposerDraft(target);
    const annotation = draft?.previewAnnotations[0];
    expect(annotation?.pageUrl).toBe("generated.png");
    expect(annotation?.comment).toContain("Move this line");
    expect(annotation?.regions[0]?.rect.x).toBeCloseTo(40, 0);
    expect(draft?.images).toHaveLength(1);
    expect(draft?.images[0]?.id).toBe(annotation?.id);
    const bitmap = await createImageBitmap(draft!.images[0]!.file);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    expect(ctx.getImageData(100, 80, 1, 1).data[3]).toBeGreaterThan(0);
    expect(ctx.getImageData(40, 65, 1, 1).data[3]).toBeGreaterThan(0);
    expect(ctx.getImageData(280, 200, 1, 1).data[3]).toBe(0);
  });

  it("opens on the tool used last, and its shortcuts pick a tool without closing", async () => {
    localStorage.removeItem("t3code.markupEntryMode");
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    const target = {
      environmentId: EnvironmentId.make("local"),
      threadId: ThreadId.make("markup-entry"),
    };
    await using screen = await render(
      <MediaAnnotationContext value={{ target, environmentId: target.environmentId }}>
        <ExpandedImageDialog
          preview={{ images: [{ src: canvas.toDataURL(), name: "entry.png" }], index: 0 }}
          onClose={vi.fn()}
        />
      </MediaAnnotationContext>,
    );
    const entry = screen.getByRole("button", { name: "Comment or draw" });
    const overlay = screen.getByRole("application", { name: "Draw on entry.png" });
    const pressed = (name: string) =>
      expect
        .element(screen.getByRole("button", { name, exact: true }))
        .toHaveAttribute("aria-pressed", "true");
    const shortcut = (key: "c" | "p") =>
      userEvent.keyboard(`{ControlOrMeta>}{Alt>}${key}{/Alt}{/ControlOrMeta}`);
    const closeTools = async () => {
      await userEvent.click(screen.getByRole("button", { name: "Close (Esc)" }));
      await expect.element(overlay).not.toBeInTheDocument();
    };

    await userEvent.click(entry);
    await pressed("Comment (C)");
    await userEvent.keyboard("e");
    await shortcut("p");
    await pressed("Pen (D)");
    await shortcut("p");
    await pressed("Pen (D)");
    await closeTools();

    await userEvent.click(entry);
    await pressed("Pen (D)");
    await shortcut("c");
    await shortcut("c");
    await pressed("Comment (C)");
    await closeTools();

    await expect.element(entry).toHaveFocus();
    await shortcut("p");
    await pressed("Pen (D)");
  });

  it("cancels unfinished images when advancing and closing the gallery", async () => {
    const session = cdp();
    // Await the CDP events themselves: on a busy runner they arrive later than waitFor's 1s.
    const requests = [Promise.withResolvers<string>(), Promise.withResolvers<string>()];
    let requestCount = 0;
    const sent = (event: { requestId: string; request: { url: string } }) => {
      if (event.request.url.includes("/__test-pending/")) {
        requests[requestCount++]?.resolve(event.requestId);
      }
    };
    const cancellations = new Map<string, PromiseWithResolvers<void>>();
    const cancellation = (requestId: string) => {
      const pending = cancellations.get(requestId) ?? Promise.withResolvers<void>();
      cancellations.set(requestId, pending);
      return pending;
    };
    const failed = (event: { requestId: string; canceled?: boolean }) => {
      if (event.canceled) cancellation(event.requestId).resolve();
    };
    session.on("Network.requestWillBeSent", sent);
    session.on("Network.loadingFailed", failed);
    await session.send("Network.enable");
    try {
      const first = { src: "/__test-pending/gallery-one.png", name: "one.png" };
      const images = [first, { src: "/__test-pending/gallery-two.png", name: "two.png" }];
      // A discarded render must not keep the first slide's request alive.
      const Pending = lazy(() => Promise.withResolvers<never>().promise);
      await using screen = await render(
        <Suspense fallback={null}>
          <ZoomableImage {...first} onError={vi.fn()} />
          <Pending />
        </Suspense>,
        // The gallery handles slide navigation without reading or changing the route.
        { router: false },
      );
      await screen.rerender(
        <ExpandedImageDialog preview={{ images, index: 0 }} onClose={vi.fn()} />,
      );
      const firstRequest = await requests[0]!.promise;
      expect(requestCount).toBe(1);
      await userEvent.click(page.getByRole("button", { name: "Next media" }));
      await cancellation(firstRequest).promise;
      const secondRequest = await requests[1]!.promise;
      await screen.unmount();
      await cancellation(secondRequest).promise;
      expect(requestCount).toBe(2);
    } finally {
      session.off("Network.requestWillBeSent", sent);
      session.off("Network.loadingFailed", failed);
      await session.send("Network.disable");
    }
  });

  it("disables Draw when the image fails to load", async () => {
    const file = new File(["not an image"], "shot.png", { type: "image/png" });
    const edit = { file, name: "shot.png", mimeType: "image/png", save: vi.fn() };
    await using screen = await render(
      <ExpandedImageDialog
        preview={{
          images: [
            { src: "data:image/png;base64,AAAA", name: "shot.png", mimeType: "image/png", edit },
          ],
          index: 0,
        }}
        onClose={vi.fn()}
      />,
      { router: false },
    );

    await expect.element(screen.getByText(/could not be loaded|Image unavailable/)).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Draw" })).toBeDisabled();
  });

  it("Enter saves after using the canvas following a toolbar click", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const src = canvas.toDataURL("image/png");
    const file = new File([await (await fetch(src)).blob()], "shot.png", { type: "image/png" });
    const save = vi.fn(async (saved: File) => ({ src, file: saved }));
    const edit = { file, name: "shot.png", mimeType: "image/png", save };
    await using screen = await render(
      <ExpandedImageDialog
        preview={{ images: [{ src, name: "shot.png", mimeType: "image/png", edit }], index: 0 }}
        onClose={vi.fn()}
      />,
      // The dialog renders no links and reads no route.
      { router: false },
    );

    await userEvent.click(screen.getByRole("button", { name: "Draw" }));
    const overlay = screen.getByRole("application", { name: "Draw on shot.png" });
    await expect.element(overlay).toBeVisible();
    const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const mouse = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
      cdp().send("Input.dispatchMouseEvent", {
        type,
        x: frame.left + x,
        y: frame.top + y,
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: 1,
      });
    const strokeCount = () => overlay.element().querySelectorAll("svg[viewBox] > path").length;
    const drawStroke = async (yOffset: number) => {
      const before = strokeCount();
      const box = overlay.element().getBoundingClientRect();
      await mouse("mousePressed", box.left + 10, box.top + yOffset);
      await mouse("mouseMoved", box.left + 40, box.top + yOffset);
      await mouse("mouseReleased", box.left + 40, box.top + yOffset);
      await vi.waitFor(() => expect(strokeCount()).toBe(before + 1));
    };
    const erase = screen.getByRole("button", { name: "Eraser (E)" });
    const done = screen.getByRole("button", { name: "Done" });

    for (const yOffset of [12, 36]) await drawStroke(yOffset);

    await userEvent.click(erase);
    await expect.element(overlay).toHaveFocus();
    const box = overlay.element().getBoundingClientRect();
    await mouse("mousePressed", box.left + 25, box.top + 36);
    await mouse("mouseReleased", box.left + 25, box.top + 36);
    await vi.waitFor(() => expect(strokeCount()).toBe(1));
    await expect.element(overlay).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    await expect.element(done).not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Draw" })).toHaveFocus();
  });

  it("undoes and switches tools on non-Latin layouts and keeps Dvorak mappings", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    const src = canvas.toDataURL("image/png");
    const file = new File([await (await fetch(src)).blob()], "shot.png", { type: "image/png" });
    const save = vi.fn(async (saved: File) => ({ src, file: saved }));
    const edit = { file, name: "shot.png", mimeType: "image/png", save };
    await using screen = await render(
      <ExpandedImageDialog
        preview={{ images: [{ src, name: "shot.png", mimeType: "image/png", edit }], index: 0 }}
        onClose={vi.fn()}
      />,
      { router: false },
    );

    await userEvent.click(screen.getByRole("button", { name: "Draw" }));
    const overlay = screen.getByRole("application", { name: "Draw on shot.png" });
    await expect.element(overlay).toBeVisible();
    const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const mouse = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) =>
      cdp().send("Input.dispatchMouseEvent", {
        type,
        x: frame.left + x,
        y: frame.top + y,
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: 1,
      });
    const strokeCount = () => overlay.element().querySelectorAll("svg[viewBox] > path").length;
    const drawStroke = async () => {
      const before = strokeCount();
      const box = overlay.element().getBoundingClientRect();
      await mouse("mousePressed", box.left + 10, box.top + 20);
      await mouse("mouseMoved", box.left + 45, box.top + 20);
      await mouse("mouseReleased", box.left + 45, box.top + 20);
      await vi.waitFor(() => expect(strokeCount()).toBe(before + 1));
    };
    const modMask = isMacPlatform(navigator.platform) ? 4 : 2;
    const press = async (key: string, code: string, vk: number, modifiers: number) => {
      await act(async () => {
        await cdp().send("Input.dispatchKeyEvent", {
          type: "rawKeyDown",
          key,
          code,
          modifiers,
          windowsVirtualKeyCode: vk,
        });
        await cdp().send("Input.dispatchKeyEvent", {
          type: "keyUp",
          key,
          code,
          modifiers,
          windowsVirtualKeyCode: vk,
        });
      });
    };

    // Russian, Russian CapsLock and Greek layouts report a localized key with physical code KeyZ.
    for (const key of ["я", "Я", "ζ"]) {
      await drawStroke();
      await press(key, "KeyZ", 90, modMask);
      await vi.waitFor(() => expect(strokeCount()).toBe(0));
    }

    // On Dvorak physical KeyZ types ";", so it must not undo; physical Slash types "z" and does.
    await drawStroke();
    await press(";", "KeyZ", 186, modMask);
    expect(strokeCount()).toBe(1);
    await press("z", "Slash", 90, modMask);
    await vi.waitFor(() => expect(strokeCount()).toBe(0));

    // Tool letters follow the layout the same way: Russian types "у" on physical KeyE.
    await press("у", "KeyE", 69, 0);
    await expect
      .element(screen.getByRole("button", { name: "Eraser (E)" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("keeps an unsent drawing with its own image among others of the same name and size", async () => {
    const shot = (color: string) => {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 320;
      const context = canvas.getContext("2d")!;
      context.fillStyle = color;
      context.fillRect(0, 0, 480, 320);
      return canvas.toDataURL();
    };
    const target = {
      environmentId: EnvironmentId.make("local"),
      threadId: ThreadId.make("same-name-images"),
    };
    const images = ["red", "blue"].map((color) => ({
      src: shot(color),
      attachmentId: `${color}-shot`,
      name: "screenshot.png",
    }));
    await using screen = await render(
      <MediaAnnotationContext value={{ target, environmentId: target.environmentId }}>
        <ExpandedImageDialog preview={{ images, index: 0 }} onClose={vi.fn()} />
      </MediaAnnotationContext>,
    );
    const overlay = screen.getByRole("application", { name: "Draw on screenshot.png" });
    const strokeCount = () => overlay.element().querySelectorAll("svg[viewBox] > path").length;
    const open = async () => {
      await userEvent.click(screen.getByRole("button", { name: "Comment or draw" }));
      await expect.element(overlay).toBeVisible();
    };
    const leave = () => userEvent.click(screen.getByRole("button", { name: "Close (Esc)" }));
    await open();
    await userEvent.keyboard("d");
    await userEvent.dragAndDrop(overlay, overlay, {
      sourcePosition: { x: 40, y: 40 },
      targetPosition: { x: 120, y: 60 },
    });
    expect(strokeCount()).toBe(1);
    await leave();

    await userEvent.click(screen.getByRole("button", { name: "Next media" }));
    await open();
    expect(strokeCount()).toBe(0);
    await expect.element(screen.getByRole("button", { name: "Done" })).toBeVisible();
    await leave();

    await userEvent.click(screen.getByRole("button", { name: "Previous media" }));
    await open();
    expect(strokeCount()).toBe(1);
  });

  it("keeps the zoomed image in place when a drawing is cancelled", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1800;
    canvas.height = 2400;
    const src = canvas.toDataURL("image/png");
    const file = new File([await (await fetch(src)).blob()], "shot.png", { type: "image/png" });
    await using screen = await render(
      <ExpandedImageDialog
        preview={{
          images: [
            {
              src,
              name: "shot.png",
              edit: { file, name: "shot.png", mimeType: "image/png", save: vi.fn() },
            },
          ],
          index: 0,
        }}
        onClose={vi.fn()}
      />,
      { router: false },
    );
    const image = screen.getByRole("region", { name: "shot.png, zoomable image" });
    await expect.poll(() => image.element().clientWidth).toBeGreaterThan(100);
    const viewport = image.element() as HTMLElement;
    viewport.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => viewport.scrollWidth).toBeGreaterThan(viewport.clientWidth);
    viewport.scrollTo(30, 20);
    expect([viewport.scrollLeft, viewport.scrollTop]).toEqual([30, 20]);
    await userEvent.click(screen.getByRole("button", { name: "Draw" }));
    await expect
      .element(screen.getByRole("application", { name: "Draw on shot.png" }))
      .toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByRole("button", { name: "Draw" })).toBeVisible();
    expect([viewport.scrollLeft, viewport.scrollTop]).toEqual([30, 20]);
  });

  it("picking a color swatch while typing a text label recolors the preview and saved image", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 240;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Expected a 2d canvas context");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL("image/png");
    const file = new File([await (await fetch(src)).blob()], "shot.png", { type: "image/png" });
    let savedFile: File | null = null;
    const save = vi.fn(async (saved: File) => {
      savedFile = saved;
      return { src, file: saved };
    });
    await using screen = await render(
      <ExpandedImageDialog
        preview={{
          images: [
            {
              src,
              name: "shot.png",
              mimeType: "image/png",
              edit: { file, name: "shot.png", mimeType: "image/png", save },
            },
          ],
          index: 0,
        }}
        onClose={vi.fn()}
      />,
      // The dialog renders no links and reads no route.
      { router: false },
    );

    await userEvent.click(screen.getByRole("button", { name: "Draw" }));
    await userEvent.click(screen.getByRole("button", { name: "Text (T)" }));
    const overlay = screen.getByRole("application", { name: "Draw on shot.png" });
    await expect.element(overlay).toBeVisible();
    const box = overlay.element().getBoundingClientRect();
    const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
    await cdp().send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: frame.left + box.left + 80,
      y: frame.top + box.top + 80,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await cdp().send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: frame.left + box.left + 80,
      y: frame.top + box.top + 80,
      button: "left",
      buttons: 0,
      clickCount: 1,
    });

    const input = screen.getByRole("textbox", { name: "Text label" });
    await userEvent.type(input, "Bug");
    await userEvent.click(screen.getByRole("button", { name: "Color and size" }));
    await userEvent.click(page.getByRole("radio", { name: "Green" }));
    await userEvent.click(screen.getByRole("button", { name: "Color and size" }));
    const green = page.getByRole("radio", { name: "Green" });
    await expect.element(green).toHaveAttribute("aria-checked", "true");
    (green.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowRight}");
    const blue = page.getByRole("radio", { name: "Blue" });
    await expect.element(blue).toHaveFocus();
    await expect.element(blue).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{Enter}");
    await userEvent.type(input, " here");
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => {
      const label = overlay.element().querySelector("text");
      expect(label?.textContent).toBe("Bug here");
      expect(label?.getAttribute("fill")).toBe("#3b82f6");
    });

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    if (!savedFile) throw new Error("Expected flattened image file");

    const bitmap = await createImageBitmap(savedFile);
    using _bitmap = { [Symbol.dispose]: () => bitmap.close() };
    const decoded = document.createElement("canvas");
    decoded.width = bitmap.width;
    decoded.height = bitmap.height;
    const decodedContext = decoded.getContext("2d");
    if (!decodedContext) throw new Error("Expected a 2d canvas context");
    decodedContext.drawImage(bitmap, 0, 0);
    const { data } = decodedContext.getImageData(0, 0, decoded.width, decoded.height);
    let redPixels = 0;
    let bluePixels = 0;
    for (let index = 0; index < data.length; index += 4) {
      const r = data[index]!;
      const g = data[index + 1]!;
      const b = data[index + 2]!;
      if (r > 180 && g < 120 && b < 120) redPixels += 1;
      else if (b > 150 && r < 120) bluePixels += 1;
    }
    expect(bluePixels).toBeGreaterThan(0);
    expect(redPixels).toBe(0);
  });

  it("handles image annotation keyboard shortcuts in a thread pop-out", async () => {
    const popoutWindow = window.open("about:blank", "", "popup,width=640,height=480");
    if (popoutWindow === null) throw new Error("expected pop-out window to open");
    using _popout = { [Symbol.dispose]: () => popoutWindow.close() };
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    const src = canvas.toDataURL("image/png");
    const file = new File([await (await fetch(src)).blob()], "shot.png", { type: "image/png" });
    const save = vi.fn(async (saved: File) => ({ src, file: saved }));
    const edit = { file, name: "shot.png", mimeType: "image/png", save };

    await using _screen = await render(
      createPortal(
        <OwnerWindowContext value={popoutWindow}>
          <PortalContainerContext value={popoutWindow.document.body}>
            <ExpandedImageDialog
              preview={{
                images: [{ src, name: "shot.png", mimeType: "image/png", edit }],
                index: 0,
              }}
              onClose={vi.fn()}
            />
          </PortalContainerContext>
        </OwnerWindowContext>,
        popoutWindow.document.body,
      ),
      // The dialog renders no links and reads no route.
      { router: false },
    );

    const drawButton = await vi.waitFor(() => {
      const button = popoutWindow.document.querySelector<HTMLButtonElement>(
        'button[aria-label="Draw"]:not(:disabled)',
      );
      if (button === null) throw new Error("waiting for enabled Draw button");
      return button;
    });
    await act(async () => {
      drawButton.click();
    });

    const overlay = await vi.waitFor(() => {
      const surface = popoutWindow.document.querySelector<HTMLElement>(
        '[aria-label="Draw on shot.png"]',
      );
      if (surface === null) throw new Error("waiting for annotation overlay");
      return surface;
    });

    const PopoutKeyboardEvent = (popoutWindow as typeof window).KeyboardEvent;
    const PopoutPointerEvent = (popoutWindow as typeof window).PointerEvent;
    const press = (key: string, init: KeyboardEventInit = {}) =>
      act(async () => {
        (popoutWindow.document.activeElement ?? popoutWindow.document.body).dispatchEvent(
          new PopoutKeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
        );
      });

    // Tool shortcut `t` switches to Text tool in the pop-out.
    const textTool = popoutWindow.document.querySelector<HTMLButtonElement>(
      'button[aria-label="Text (T)"]',
    );
    if (textTool === null) throw new Error("expected Text tool button");
    expect(textTool.getAttribute("aria-pressed")).toBe("false");
    await press("t");
    expect(textTool.getAttribute("aria-pressed")).toBe("true");

    // Clicking the canvas opens the text label; Escape cancels only the label.
    // Dispatched events have no active pointer to capture.
    overlay.setPointerCapture = () => {};
    const box = overlay.getBoundingClientRect();
    const labelSelector = 'textarea[aria-label="Text label"]';
    const placeLabel = async (pointerId: number) => {
      await act(async () => {
        for (const type of ["pointerdown", "pointerup"])
          overlay.dispatchEvent(
            new PopoutPointerEvent(type, {
              button: 0,
              buttons: type === "pointerdown" ? 1 : 0,
              pointerId,
              clientX: box.left + 40,
              clientY: box.top + 40,
              bubbles: true,
              cancelable: true,
            }),
          );
      });
      const label = popoutWindow.document.querySelector<HTMLTextAreaElement>(labelSelector);
      if (label === null) throw new Error("expected text label");
      return label;
    };
    await placeLabel(1);
    await press("Escape");
    expect(popoutWindow.document.querySelector(labelSelector)).toBeNull();
    expect(overlay.isConnected).toBe(true);

    // Committing a text label and pressing Mod+Z undoes it in the pop-out.
    const setValue = Object.getOwnPropertyDescriptor(
      (popoutWindow as typeof window).HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    if (!setValue) throw new Error("expected pop-out HTMLTextAreaElement value setter");
    const PopoutEvent = (popoutWindow as typeof window).Event;
    const label = await placeLabel(2);
    await act(async () => {
      setValue.call(label, "Note");
      label.dispatchEvent(new PopoutEvent("input", { bubbles: true }));
    });
    await press("Enter");
    expect(overlay.querySelector("text")?.textContent).toBe("Note");

    const modKey = isMacPlatform(navigator.platform) ? { metaKey: true } : { ctrlKey: true };
    await press("z", modKey);
    expect(overlay.querySelector("text")).toBeNull();
  });
});
