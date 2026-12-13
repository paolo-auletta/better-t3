import { CornerDownLeft, Scan, X } from "lucide-react";
import { nextFileCommentId } from "./fileCommentAnnotations";
import type {
  PreviewAnnotationPayload,
  PreviewAnnotationRect,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { useState, type PointerEvent } from "react";
import { useGT } from "gt-react";
import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { capturePreviewAnnotationScreenshot } from "~/lib/previewAnnotation";
import { readComposerImageBytes } from "../chat/composerAttachmentFiles";

const ink = "#6868ed";
type Point = { x: number; y: number };

function capture(root: HTMLElement, box: PreviewAnnotationRect) {
  const panel = root.getBoundingClientRect();
  const x = panel.left + box.x,
    y = panel.top + box.y;
  const source = Array.from(
    root.parentElement!.querySelectorAll<
      HTMLCanvasElement | HTMLImageElement | HTMLIFrameElement | HTMLVideoElement
    >("canvas, img, iframe:not([inert]), video"),
  ).find((node) => {
    const r = node.getBoundingClientRect();
    return (
      r.left <= x + box.width / 2 &&
      r.right >= x + box.width / 2 &&
      r.top <= y + box.height / 2 &&
      r.bottom >= y + box.height / 2
    );
  });
  const bounds = source?.getBoundingClientRect() ?? panel;
  const left = Math.max(0, x - bounds.left),
    top = Math.max(0, y - bounds.top);
  const rect = {
    x: left,
    y: top,
    width: Math.min(bounds.width - left, x + box.width - bounds.left - left),
    height: Math.min(bounds.height - top, y + box.height - bounds.top - top),
  };
  const round = Math.round;
  const frame = source instanceof HTMLIFrameElement;
  const scroll =
    frame && source.dataset.scrollY !== undefined
      ? ", scroll " + source.dataset.scrollX + ", " + source.dataset.scrollY
      : "";
  const label =
    source instanceof HTMLCanvasElement
      ? source.getAttribute("aria-label")
      : source instanceof HTMLVideoElement
        ? source.currentTime.toFixed(2) + "s"
        : null;
  const surface = frame || !source ? "viewport" : "rendered content";
  const location = [
    label,
    `top-left (${round(left)}, ${round(top)}), size ${round(rect.width)}×${round(rect.height)} in ${round(bounds.width)}×${round(bounds.height)} ${surface}${scroll}`,
  ]
    .filter(Boolean)
    .join(", ");
  let screenshot: PreviewAnnotationPayload["screenshot"] = null;
  if (source && !frame) {
    const pad = 64;
    const sx = Math.max(0, left - pad),
      sy = Math.max(0, top - pad);
    const w = Math.min(bounds.width - sx, left + rect.width + pad - sx),
      h = Math.min(bounds.height - sy, top + rect.height + pad - sy);
    const scale = Math.min(2, 1440 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext("2d");
    if (ctx)
      try {
        ctx.scale(scale, scale);
        ctx.drawImage(source, -sx, -sy, bounds.width, bounds.height);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2 / scale;
        ctx.beginPath();
        ctx.roundRect(
          left - sx + 1 / scale,
          top - sy + 1 / scale,
          rect.width - 2 / scale,
          rect.height - 2 / scale,
          5,
        );
        ctx.stroke();
        screenshot = {
          dataUrl: canvas.toDataURL(),
          width: canvas.width,
          height: canvas.height,
          cropRect: { x: sx, y: sy, width: w, height: h },
        };
      } catch {
        /* Cross-origin assets may prohibit pixel access. Keep the coordinates. */
      }
  }
  return { rect, location, screenshot, label, panelHeight: panel.height };
}

export function RegionComment({
  path,
  target,
  close,
}: {
  path: string;
  target: ScopedThreadRef | DraftId;
  close: () => void;
}) {
  const gt = useGT();
  const [start, setStart] = useState<Point | null>(null);
  const [box, setBox] = useState<PreviewAnnotationRect | null>(null);
  const [pick, setPick] = useState<ReturnType<typeof capture> | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  function point(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(r.width, Math.max(0, e.clientX - r.left)),
      y: Math.min(r.height, Math.max(0, e.clientY - r.top)),
    };
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = point(e);
    const selection = {
      x: Math.min(start.x, p.x),
      y: Math.min(start.y, p.y),
      width: Math.abs(start.x - p.x),
      height: Math.abs(start.y - p.y),
    };
    setBox(selection);
    return selection;
  }
  async function add() {
    if (!pick || busy || !text.trim()) return;
    setBusy(true);
    const id = nextFileCommentId();
    const annotation: PreviewAnnotationPayload = {
      id,
      pageUrl: path,
      pageTitle: path.split("/").pop() ?? path,
      comment: text.trim() + "\n[" + pick.location + "]",
      regions: [{ id, rect: pick.rect }],
      elements: [],
      strokes: [],
      styleChanges: [],
      createdAt: new Date().toISOString(),
      screenshot: pick.screenshot,
    };
    const store = useComposerDraftStore.getState();
    try {
      const result = capturePreviewAnnotationScreenshot(annotation);
      if (result.status === "captured") {
        const file = result.file;
        await readComposerImageBytes(file);
        if (
          !store.addImage(target, {
            id,
            type: "image",
            file,
            name: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            previewUrl: pick.screenshot!.dataUrl,
          })
        )
          throw new Error("Attachment rejected");
      } else if (result.status === "failed") throw new Error("Invalid crop");
      store.addPreviewAnnotation(target, annotation);
      close();
    } catch {
      setBusy(false);
      setError(true);
    }
  }
  return (
    <div
      className="absolute inset-0 z-50 overflow-hidden"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <div
        tabIndex={0}
        ref={(node) => {
          if (node && !pick) node.focus({ preventScroll: true });
        }}
        className="absolute inset-0 touch-none cursor-crosshair outline-none"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary || busy) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setStart(point(e));
          setBox(null);
          setPick(null);
          setError(false);
        }}
        onPointerMove={drag}
        onPointerCancel={() => {
          setStart(null);
          setBox(null);
        }}
        onPointerUp={(e) => {
          const b = drag(e);
          if (!b) return;
          setStart(null);
          if (b.width < 5 || b.height < 5) {
            setBox(null);
            return;
          }
          setPick(capture(e.currentTarget.parentElement!, b));
        }}
      />
      {box && (
        <div
          className="pointer-events-none absolute rounded-md"
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
            boxShadow: `0 0 0 1.5px ${ink}, 0 0 0 3px #ffffff80, 0 0 0 9999px rgb(18 22 42 / 16%)`,
          }}
        >
          {box.width > 22 &&
            box.height > 22 &&
            ["-top-1 -left-1", "-top-1 -right-1", "-bottom-1 -left-1", "-bottom-1 -right-1"].map(
              (position) => (
                <span
                  key={position}
                  className={`absolute size-2 rounded-full bg-white shadow-sm ${position}`}
                  style={{ border: `1.5px solid ${ink}` }}
                />
              ),
            )}
        </div>
      )}
      {pick && box ? (
        <form
          className="absolute w-80 overflow-auto rounded-2xl border border-border/70 bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-xl"
          style={{
            maxWidth: "calc(100% - 16px)",
            left: `clamp(8px, ${box.x + box.width / 2}px - 10rem, 100% - 20rem - 8px)`,
            maxHeight: "100%",
            ...(pick.panelHeight - box.y - box.height >= 146 ||
            pick.panelHeight - box.y - box.height >= box.y
              ? { top: `max(0px,min(${box.y + box.height + 12}px,100% - 134px))` }
              : { bottom: `max(0px,min(${pick.panelHeight - box.y + 12}px,100% - 134px))` }),
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="mb-1.5 flex items-center gap-2 text-muted-foreground">
            {pick.screenshot ? (
              <img
                src={pick.screenshot.dataUrl}
                alt={gt`Selected area attached to comment`}
                className="h-6 w-10 shrink-0 rounded-md border bg-background object-contain"
              />
            ) : (
              <Scan className="size-4" />
            )}
            <span className="min-w-0 truncate">{path.split("/").pop()}</span>
            {pick.label && <span className="shrink-0">· {pick.label}</span>}
            {!pick.screenshot && <span className="shrink-0">{gt`Coordinates only`}</span>}
            <button
              type="button"
              aria-label={gt`Cancel`}
              onClick={close}
              className="ml-auto rounded-full p-1 hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <textarea
            autoFocus
            aria-label={gt`Region comment`}
            placeholder={gt`What should change here?`}
            className="block h-10 w-full resize-none bg-transparent px-0.5 text-sm leading-5 outline-none placeholder:text-muted-foreground"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void add();
              }
            }}
          />
          <div className="mt-1 flex items-center justify-end gap-2">
            {error && (
              <span
                role="alert"
                className="mr-auto text-destructive"
              >{gt`Could not attach crop`}</span>
            )}
            <button
              disabled={busy || !text.trim()}
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-3 py-1.5 font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-40"
            >
              {gt`Add to chat`}
              <CornerDownLeft className="size-3 opacity-70" aria-hidden />
            </button>
          </div>
        </form>
      ) : (
        !start && (
          <button
            className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 whitespace-nowrap rounded-full border border-border/60 bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-md"
            onClick={close}
          >
            <Scan className="size-3.5" style={{ color: ink }} />
            {gt`Drag to select`}
            <kbd className="rounded border px-1 text-muted-foreground">Esc</kbd>
          </button>
        )
      )}
    </div>
  );
}
