import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { PreviewAnnotationPayload, PreviewAnnotationRect } from "@t3tools/contracts/ipc";
import {
  type ComposerImageAttachment,
  type DraftId,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { capturePreviewAnnotationScreenshot } from "~/lib/previewAnnotation";
import { readComposerImageBytes } from "../chat/composerAttachmentFiles";

// The crop sent to the agent is an image, not themed UI, so its outline keeps fixed colors.
const ink = "rgba(25,25,25,.75)";
const KEY_STEP_PX = 10;
const MIN_KEY_SIZE_PX = 16;

export const ARROWS: Record<string, readonly [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Moves the selection with the arrow keys, or resizes it with Shift, inside the surface. */
export function nudge(
  box: PreviewAnnotationRect,
  [dx, dy]: readonly [number, number],
  resize: boolean,
  bounds: { width: number; height: number },
  scale = 1,
): PreviewAnnotationRect {
  const step = KEY_STEP_PX * scale;
  const minimum = MIN_KEY_SIZE_PX * scale;
  if (resize) {
    const width = Math.min(bounds.width - box.x, Math.max(minimum, box.width + dx * step));
    const height = Math.min(bounds.height - box.y, Math.max(minimum, box.height + dy * step));
    return { ...box, width, height };
  }
  return {
    ...box,
    x: Math.min(bounds.width - box.width, Math.max(0, box.x + dx * step)),
    y: Math.min(bounds.height - box.height, Math.max(0, box.y + dy * step)),
  };
}
export type SendAnnotation = (
  annotation: PreviewAnnotationPayload,
  image: ComposerImageAttachment | null,
) => void;

type Screenshot = PreviewAnnotationPayload["screenshot"];

/** Draws the region with some of what surrounds it, and outlines it. */
export function crop(
  source: CanvasImageSource,
  bounds: { width: number; height: number },
  rect: PreviewAnnotationRect,
  mode: "region" | "full" | "drawing" = "region",
): Screenshot {
  const full = mode !== "region";
  const pad = full ? Math.max(bounds.width, bounds.height) : 64;
  const sx = Math.max(0, rect.x - pad),
    sy = Math.max(0, rect.y - pad);
  const w = Math.min(bounds.width - sx, rect.x + rect.width + pad - sx),
    h = Math.min(bounds.height - sy, rect.y + rect.height + pad - sy);
  const scale = Math.min(full ? 1 : 2, (full ? 2048 : 1440) / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  try {
    ctx.scale(scale, scale);
    ctx.drawImage(source, -sx, -sy, bounds.width, bounds.height);
    if (mode !== "drawing") {
      ctx.strokeStyle = "#fff";
      ctx.beginPath();
      ctx.roundRect(
        rect.x - sx + 1 / scale,
        rect.y - sy + 1 / scale,
        rect.width - 2 / scale,
        rect.height - 2 / scale,
        5,
      );
      ctx.lineWidth = 4 / scale;
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2 / scale;
      ctx.stroke();
    }
    return {
      dataUrl: canvas.toDataURL(),
      width: canvas.width,
      height: canvas.height,
      cropRect: { x: sx, y: sy, width: w, height: h },
    };
  } catch {
    /* Cross-origin assets may prohibit pixel access. Keep the coordinates. */
    return null;
  }
}

export async function storeRegionAnnotation(
  target: ScopedThreadRef | DraftId,
  annotation: PreviewAnnotationPayload,
  {
    onSend,
    keepFocus,
  }: {
    readonly onSend?: SendAnnotation | undefined;
    /** Adds it at the end of the message, since placing it at the caret moves focus there. */
    readonly keepFocus: boolean;
  },
) {
  const store = useComposerDraftStore.getState();
  const result = capturePreviewAnnotationScreenshot(annotation);
  if (result.status === "failed") return false;
  let image: ComposerImageAttachment | null = null;
  if (result.status === "captured") {
    const file = result.file;
    await readComposerImageBytes(file);
    image = {
      id: annotation.id,
      type: "image",
      file,
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      previewUrl: annotation.screenshot!.dataUrl,
    };
    if (!store.addImage(target, image)) return false;
  }
  store.addPreviewAnnotation(target, annotation, { insertAtCaret: !keepFocus });
  onSend?.(annotation, image);
  return true;
}
