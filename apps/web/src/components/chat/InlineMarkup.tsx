import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { observeResize } from "~/lib/observeResize";
import { isHTMLElementOfAnyWindow } from "~/lib/ownerWindow";
import { readableImage } from "~/lib/readableImage";
import { AnnotationSurface } from "../annotation/AnnotationSurface";
import type { AnnotationPage } from "../annotation/annotationPage";
import { SURFACE_SUBHEADER_CLASS } from "../surfaceSubheader";
import { ZoomableImageNaturalSize } from "./ZoomableImage";
import type { MediaAnnotationDestination } from "./MediaAnnotationContext";

export async function imageMarkupFile(image: HTMLImageElement) {
  const pixels = await readableImage(image);
  if (!pixels) throw new Error("Cannot read preview");
  const canvas = image.ownerDocument.createElement("canvas");
  canvas.width = pixels.naturalWidth;
  canvas.height = pixels.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot draw preview");
  context.drawImage(pixels, 0, 0);
  return canvasFile(canvas);
}
export async function canvasFile(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw new Error("Cannot encode preview");
  return new File([blob], "preview.png", { type: "image/png" });
}

function hideControls(video: HTMLVideoElement) {
  const { controls } = video;
  video.controls = false;
  return () => {
    video.controls = controls;
  };
}

/** Covers a video's picture, without the bars around it, at whatever size the panel gives it. */
function PictureLayer({
  video,
  size,
  ref,
}: {
  video: HTMLVideoElement;
  size: { width: number; height: number };
  ref: Ref<HTMLDivElement>;
}) {
  const [box, setBox] = useState<CSSProperties>({ inset: 0 });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the video, which only layout knows
  useLayoutEffect(() => {
    const parent = video.offsetParent;
    if (!parent) return;
    return observeResize([video, parent], () => {
      const outer = parent.getBoundingClientRect();
      const inner = video.getBoundingClientRect();
      const fit = Math.min(inner.width / size.width, inner.height / size.height);
      const width = size.width * fit;
      const height = size.height * fit;
      setBox({
        left: inner.left - outer.left + (inner.width - width) / 2,
        top: inner.top - outer.top + (inner.height - height) / 2,
        width,
        height,
      });
    });
  }, [video, size]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the player's bar would hide part of the frame, and cannot be reached under the marks
  useLayoutEffect(() => hideControls(video), [video]);
  return <div ref={ref} className="absolute z-10" style={box} />;
}

/** Annotates what `host` shows, with the tools in place of the panel's own header row. */
export function InlineMarkup({
  host,
  over,
  page,
  revision,
  watch,
  size,
  file,
  name,
  id,
  actions,
  comment,
  destination,
  close,
  location,
  marksOnly = false,
}: {
  host: HTMLElement;
  /** A video inside `host`, which it need not fill: the marks go on its picture alone. */
  over?: HTMLVideoElement | undefined;
  page?: AnnotationPage | undefined;
  /** Which version of the content this is; a drawing left on another one stays with that. */
  revision?: string | undefined;
  /** Calls back when other content takes its place, which ends the session. */
  watch?: ((changed: () => void) => () => void) | undefined;
  size: { width: number; height: number };
  file: () => Promise<File>;
  name: string;
  /** Tells it from other content of the same name. */
  id?: string | undefined;
  /** What of the header row stays while the tools are in its place. */
  actions?: ReactNode;
  comment: boolean;
  destination: MediaAnnotationDestination;
  close: () => void;
  location?: string | undefined;
  marksOnly?: boolean;
}) {
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const [picture, setPicture] = useState<HTMLDivElement | null>(null);
  const surfaceHost = over ? picture : host;
  const end = useEffectEvent(close);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a file can change on disk, or its viewer go away, while it is annotated
  useEffect(() => {
    const unwatch = watch?.(() => end());
    const stopObserving = observeResize(host, () => {
      if (!host.isConnected) end();
    });
    return () => {
      unwatch?.();
      stopObserving();
    };
  }, [host, watch]);
  const [opener] = useState(() => host.ownerDocument.activeElement);
  return (
    <>
      <div className={SURFACE_SUBHEADER_CLASS} data-surface-subheader>
        <div ref={setToolbar} className="min-w-0 flex-1" />
        {actions}
      </div>
      {over
        ? createPortal(<PictureLayer key={name} video={over} size={size} ref={setPicture} />, host)
        : null}
      {toolbar &&
        surfaceHost &&
        createPortal(
          <ZoomableImageNaturalSize value={size}>
            <AnnotationSurface
              inPanel
              page={page}
              revision={revision}
              toolbarHost={toolbar}
              destination={destination}
              target={{ file, name, mimeType: "image/png", marksOnly, ...(id ? { id } : {}) }}
              sourceName={name}
              location={location}
              startInComment={comment}
              onExit={() => {
                // The header row with the opener is back once this has rendered.
                flushSync(close);
                if (isHTMLElementOfAnyWindow(opener)) opener.focus({ preventScroll: true });
              }}
              onAdded={close}
            />
          </ZoomableImageNaturalSize>,
          surfaceHost,
        )}
    </>
  );
}
