import { useMessages, useGT } from "gt-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "lucide-react";
import { ExpandedImageDialog } from "~/components/chat/ExpandedImageDialog";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { useFormattingLocale } from "~/i18n/I18nProvider";
import { observeResize } from "~/lib/observeResize";
import { AttachmentImage } from "../media/AttachmentImage";
import { cancelDetachedImage } from "../media/cancelDetachedImage";
import { FileSurfaceFailure } from "./fileSurfaceChrome";
import { previewDownloadFailure, type PreviewFailure } from "./previewFailure";
import { previewErrorText } from "./previewFailureMessages";

const MIN_ZOOM = 0.05;
/** The padding above an image plus the strip under it that keeps a fitted one clear of the controls. */
const IMAGE_HEIGHT_INSET = 72;

export default function PreviewImageContent(props: {
  readonly src: string;
  readonly name: string;
  readonly mimeType?: string;
  readonly onError?: (message: string) => void;
  readonly isLocalFile?: boolean;
  readonly onAnnotate?: (() => void) | undefined;
}) {
  const m = useMessages();
  const gt = useGT();
  const sizeFormat = new Intl.NumberFormat(useFormattingLocale());
  const [error, setError] = useState<string | null>(null);
  const [downloadTooLarge, setDownloadTooLarge] = useState<PreviewFailure | null>(null);
  const [loadAnyway, setLoadAnyway] = useState(false);
  const allowLargeFile = props.isLocalFile === true || loadAnyway || props.src.startsWith("blob:");
  const [expanded, setExpanded] = useState(false);
  const [natural, setNatural] = useState({ width: 0, height: 0, src: props.src });
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Measure the image viewport before paint and observe resizes to keep fit-to-view scaling accurate.
  useLayoutEffect(() => {
    if (error) return;
    const node = ref.current;
    if (!node) return;
    // clientWidth rounds a fractional pane size up, and an image fitted to it overflows the pane.
    // The computed size keeps the fraction; it reads "auto" while an ancestor is display:none.
    const update = () => {
      const size = getComputedStyle(node);
      setViewport({
        width: Math.floor(Number.parseFloat(size.width) || 0),
        height: Math.floor(Number.parseFloat(size.height) || 0),
      });
    };
    update();
    return observeResize(node, update);
  }, [error]);
  const fit =
    natural.width && viewport
      ? Math.min(
          1,
          Math.max(1, viewport.width - 32) / natural.width,
          Math.max(1, viewport.height - IMAGE_HEIGHT_INSET) / natural.height,
        )
      : 1;
  const scale = zoom ?? fit;
  // Several pinch events can land before a render, so each one scales the pending zoom.
  const changeZoom = (factor: number) =>
    setZoom((current) => {
      const from = current ?? fit;
      // Fit can be below the manual minimum. Zooming out must not enlarge the image or leave fit.
      if (factor === 1 || (factor < 1 && from <= MIN_ZOOM)) return current;
      return Math.max(MIN_ZOOM, Math.min(8, from * factor));
    });
  // A trackpad pinch arrives as a ctrl wheel (Chromium, Electron) or as gesture events with a
  // cumulative scale (Safari). Without these the browser zooms the whole app instead of the image.
  const gestureScale = useRef(1);
  const wheelZoom = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey || !natural.width) return;
    event.preventDefault();
    changeZoom(Math.exp(-Math.max(-25, Math.min(25, event.deltaY)) / 100));
  });
  const gestureZoom = useEffectEvent((event: Event) => {
    if (!natural.width) return;
    event.preventDefault();
    const next = (event as Event & { scale?: number }).scale;
    if (typeof next !== "number" || !Number.isFinite(next) || next <= 0) return;
    if (event.type === "gesturechange") changeZoom(next / gestureScale.current);
    gestureScale.current = next;
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- React wheel listeners are passive and React has no gesture events, so only native listeners can stop a pinch from zooming the page.
  useEffect(() => {
    if (error) return;
    const node = ref.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => wheelZoom(event);
    const onGesture = (event: Event) => gestureZoom(event);
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("gesturestart", onGesture, { passive: false });
    node.addEventListener("gesturechange", onGesture, { passive: false });
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("gesturestart", onGesture);
      node.removeEventListener("gesturechange", onGesture);
    };
  }, [error]);
  if (error)
    return (
      <FileSurfaceFailure
        message={error}
        downloadSize={{ src: props.src, sizeBytes: downloadTooLarge?.sizeBytes }}
        onLoadAnyway={
          downloadTooLarge && !allowLargeFile
            ? () => {
                setError(null);
                setDownloadTooLarge(null);
                setLoadAnyway(true);
              }
            : undefined
        }
      />
    );
  const zoomToggleLabel = zoom === null ? gt`Actual image size` : gt`Fit image`;
  return (
    <div className="@container relative flex min-h-0 flex-1 flex-col">
      <div ref={ref} className="min-h-0 flex-1 overflow-auto">
        <div
          className="flex min-h-full min-w-full items-center justify-center p-4 pb-14"
          style={{
            width: natural.width ? natural.width * scale + 32 : undefined,
            height: natural.height ? natural.height * scale + IMAGE_HEIGHT_INSET : undefined,
          }}
        >
          <div className="relative shrink-0" data-image-markup-host="">
            <button
              type="button"
              aria-label={gt`Zoom ${{ name: props.name }}`}
              className="block cursor-zoom-in"
              onClick={() => setExpanded(true)}
            >
              <AttachmentImage
                ref={cancelDetachedImage}
                name={props.name}
                mimeType={props.mimeType}
                // A discarded render never mounts, so it cannot cancel a download it started.
                src={viewport ? props.src : undefined}
                allowLargeFile={allowLargeFile}
                alt={props.name}
                className="block max-w-none"
                // A cached image has its natural size before onLoad runs, so it stays at 0x0 until the
                // fit scale is known instead of painting at full size for a frame.
                style={
                  natural.width
                    ? { width: natural.width * scale, height: natural.height * scale }
                    : { width: 0, height: 0 }
                }
                onLoad={(event) =>
                  setNatural({
                    width: event.currentTarget.naturalWidth,
                    height: event.currentTarget.naturalHeight,
                    src: event.currentTarget.currentSrc,
                  })
                }
                onError={() => {
                  const message = gt`Unable to load image.`;
                  setError(message);
                  props.onError?.(message);
                }}
                onDecodeError={(cause) => {
                  const tooLarge = previewDownloadFailure(cause);
                  const message = previewErrorText(cause, gt`Unable to load image.`, m);
                  setDownloadTooLarge(tooLarge);
                  setError(message);
                  if (!tooLarge) props.onError?.(message);
                }}
              />
            </button>
          </div>
        </div>
      </div>
      {natural.width ? (
        <div className="surface-glass absolute z-[52] bottom-3 left-1/2 flex w-max -translate-x-1/2 items-center gap-0.5 rounded-full border border-border/60 p-0.5 text-xs text-muted-foreground shadow-sm">
          <span className="hidden border-e border-border/60 ps-2.5 pe-2 tabular-nums @xs:block">
            {sizeFormat.format(natural.width)} × {sizeFormat.format(natural.height)}
          </span>
          <SharedTooltipTrigger
            render={
              <Button
                variant="ghost-muted"
                size="icon-xs-pill"
                aria-label={gt`Zoom out`}
                disabled={scale <= MIN_ZOOM}
                onClick={() => changeZoom(1 / 1.25)}
              />
            }
            label={gt`Zoom out`}
          >
            <MinusIcon />
          </SharedTooltipTrigger>
          <SharedTooltipTrigger
            render={
              <Button
                variant="ghost-muted"
                size="xs-pill"
                className="min-w-11"
                aria-label={zoomToggleLabel}
                onClick={() => setZoom(zoom === null ? 1 : null)}
              />
            }
            label={zoomToggleLabel}
          >
            {Math.round(scale * 100)}%
          </SharedTooltipTrigger>
          <SharedTooltipTrigger
            render={
              <Button
                variant="ghost-muted"
                size="icon-xs-pill"
                aria-label={gt`Zoom in`}
                disabled={scale >= 8}
                onClick={() => changeZoom(1.25)}
              />
            }
            label={gt`Zoom in`}
          >
            <PlusIcon />
          </SharedTooltipTrigger>
        </div>
      ) : null}
      {expanded ? (
        <ExpandedImageDialog
          preview={{
            images: [
              {
                src: natural.src,
                name: props.name,
                ...(props.mimeType ? { mimeType: props.mimeType } : {}),
                actionsSource: {
                  kind: "image",
                  name: props.name,
                  src: props.src,
                  copyImageSrc: natural.src,
                  ...(props.onAnnotate ? { onAnnotate: props.onAnnotate } : {}),
                },
              },
            ],
            index: 0,
          }}
          onClose={() => setExpanded(false)}
        />
      ) : null}
    </div>
  );
}
