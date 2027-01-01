import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { GuestPage } from "../annotation/guestPage";
import { InlineMarkup } from "../chat/InlineMarkup";
import type { MediaAnnotationDestination } from "../chat/MediaAnnotationContext";

/** Annotates a browser tab where it is shown. A tab streamed from a server has no page to draw in. */
export function BrowserMarkup({
  host,
  page,
  size,
  capture,
  name,
  actions,
  comment,
  destination,
  close,
}: {
  host: HTMLElement;
  page: GuestPage | null;
  size: { width: number; height: number };
  capture: () => Promise<File>;
  name: string;
  actions?: ReactNode;
  comment: boolean;
  destination: MediaAnnotationDestination;
  close: () => void;
}) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the marks out of the web page when annotating ends
  useEffect(() => () => page?.dispose(), [page]);
  return (
    <>
      {createPortal(<div ref={setLayer} className="absolute inset-0 z-[35]" />, host)}
      {layer && (
        <InlineMarkup
          host={layer}
          page={page ?? undefined}
          file={capture}
          size={size}
          name={name}
          actions={actions}
          comment={comment}
          destination={destination}
          close={close}
        />
      )}
    </>
  );
}
