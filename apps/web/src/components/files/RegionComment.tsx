import { Scan } from "lucide-react";
import { nextFileCommentId } from "./fileCommentAnnotations";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { PreviewAnnotationPayload, PreviewAnnotationRect } from "@t3tools/contracts/ipc";
import { useRef, useState, type PointerEvent } from "react";
import { useGT } from "gt-react";
import {
  type ComposerImageAttachment,
  type DraftId,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { capturePreviewAnnotationScreenshot } from "~/lib/previewAnnotation";
import { readComposerImageBytes } from "../chat/composerAttachmentFiles";

import { AssistantCitationCommentEditor } from "../chat/AssistantCitationCommentEditor";
import { Kbd } from "../ui/kbd";
import { Popover, PopoverPopup } from "../ui/popover";

const ink = "rgba(25,25,25,.75)";
type Point = { x: number; y: number };
export type SendAnnotation = (
  annotation: PreviewAnnotationPayload,
  image: ComposerImageAttachment | null,
) => void;

function capture(root: HTMLElement, box: PreviewAnnotationRect) {
  const panel = root.getBoundingClientRect();
  const x = panel.left + box.x,
    y = panel.top + box.y;
  const preview = root.parentElement!;
  const source = Array.from(
    preview.querySelectorAll<
      HTMLCanvasElement | HTMLImageElement | HTMLIFrameElement | HTMLVideoElement
    >("canvas, img, iframe, video"),
  ).find((node) => {
    // Hidden documents the panel keeps mounted sit under the shown one, inside an inert wrapper.
    const hidden = node.closest("[inert]");
    if (hidden && preview.contains(hidden)) return false;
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
        ctx.strokeStyle = "#fff";
        ctx.beginPath();
        ctx.roundRect(
          left - sx + 1 / scale,
          top - sy + 1 / scale,
          rect.width - 2 / scale,
          rect.height - 2 / scale,
          5,
        );
        ctx.lineWidth = 4 / scale;
        ctx.stroke();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2 / scale;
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
  return { rect, location, screenshot, id: nextFileCommentId() };
}

export function RegionComment({
  environmentId,
  projectId,
  path,
  target,
  onSend,
  close,
}: {
  environmentId: EnvironmentId;
  projectId?: ProjectId | undefined;
  path: string;
  target: ScopedThreadRef | DraftId;
  /** Sends the comment as its own message; left out where nothing can be sent. */
  onSend?: SendAnnotation | undefined;
  close: () => void;
}) {
  const gt = useGT();
  const dragStart = useRef<(Point & { pointerId: number }) | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [box, setBox] = useState<PreviewAnnotationRect | null>(null);
  const [pick, setPick] = useState<ReturnType<typeof capture> | null>(null);

  const [setup, setSetup] = useState(false);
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
    const start = dragStart.current;
    if (start?.pointerId !== e.pointerId) return;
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
  function rejected() {
    setBusy(false);
    setError(true);
  }
  async function add(text: string, send = false) {
    if (!pick || busy) return;
    setBusy(true);
    const id = pick.id;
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
    let image: ComposerImageAttachment | null = null;
    try {
      const result = capturePreviewAnnotationScreenshot(annotation);
      if (result.status === "captured") {
        const file = result.file;
        await readComposerImageBytes(file);
        image = {
          id,
          type: "image",
          file,
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          previewUrl: pick.screenshot!.dataUrl,
        };
        if (!store.addImage(target, image)) return rejected();
      } else if (result.status === "failed") return rejected();
      store.addPreviewAnnotation(target, annotation);
      if (send) onSend?.(annotation, image);
      close();
    } catch {
      rejected();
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
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragStart.current = { ...point(e), pointerId: e.pointerId };
          setBox({ ...point(e), width: 0, height: 0 });
          setPick(null);
          setError(false);
        }}
        onLostPointerCapture={(event) => {
          if (dragStart.current?.pointerId === event.pointerId && event.buttons !== 0)
            event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={drag}
        onPointerCancel={() => {
          dragStart.current = null;
          setBox(null);
        }}
        onPointerUp={(e) => {
          const b = drag(e);
          if (!b) return;
          dragStart.current = null;
          if (b.width < 5 || b.height < 5) {
            setBox(null);
            return;
          }
          setPick(capture(e.currentTarget.parentElement!, b));
        }}
      />
      {box && (
        <div
          ref={anchor}
          className="pointer-events-none absolute rounded-md"
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
            boxShadow: `0 0 0 1px ${ink}, 0 0 0 2px #ffffff90, 0 0 0 9999px rgb(0 0 0 / 18%)`,
          }}
        />
      )}
      {pick && box ? (
        <Popover open={!setup}>
          <PopoverPopup
            keepMounted
            anchor={anchor}
            width="md"
            padding="compact"
            sideOffset={10}
            initialFocus={inputRef}
            aria-label={gt`Region comment`}
          >
            <AssistantCitationCommentEditor
              key={pick.id}
              onVoiceSetupOpenChange={setSetup}
              citation={{ regionId: pick.id, environmentId, projectId, comment: "" }}
              inputRef={inputRef}
              onSubmit={(text) => {
                void add(text);
                return true;
              }}
              {...(onSend
                ? {
                    onSubmitAndSend: (text: string) => {
                      void add(text, true);
                      return true;
                    },
                  }
                : {})}
              onCancel={close}
            />
            {error && (
              <span
                role="alert"
                className="text-xs text-destructive"
              >{gt`Could not attach crop`}</span>
            )}
          </PopoverPopup>
        </Popover>
      ) : (
        !box && (
          <button
            className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 whitespace-nowrap rounded-full border border-border/60 bg-popover py-1.5 ps-3 pe-2 text-xs text-popover-foreground shadow-sm"
            onClick={close}
          >
            <Scan className="size-3.5 text-muted-foreground" />
            {gt`Drag to select`}
            <Kbd>Esc</Kbd>
          </button>
        )
      )}
    </div>
  );
}
