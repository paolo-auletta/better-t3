import { useEffect, useState } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { DraftId } from "~/composerDraftStore";
import { ExpandedImageDialog } from "./ExpandedImageDialog";
import { MediaAnnotationContext } from "./MediaAnnotationContext";
import type { SendAnnotation } from "~/components/annotation/regionAnnotation";

export function MediaAnnotationDialog({
  threadRef,
  environmentId,
  file,
  id,
  sourceName,
  timeSeconds,
  location,
  startInComment,
  onClose,
  onSend,
}: {
  threadRef: ScopedThreadRef | DraftId;
  environmentId?: EnvironmentId | undefined;
  file: File;
  /** Tells what it was taken from apart from others of the same name. */
  id: string | undefined;
  sourceName: string;
  timeSeconds?: number | undefined;
  location?: string | undefined;
  startInComment?: boolean | undefined;
  onClose: () => void;
  onSend?: SendAnnotation | undefined;
}) {
  const [src, setSrc] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keep the frozen frame URL alive only while its viewer is mounted
  useEffect(() => {
    const url = URL.createObjectURL(file);
    queueMicrotask(() => setSrc(url));
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const environment = typeof threadRef === "string" ? environmentId : threadRef.environmentId;
  if (!src || !environment) return null;
  const detail = timeSeconds === undefined ? location : `${timeSeconds.toFixed(3)}s`;
  return (
    <MediaAnnotationContext value={{ target: threadRef, environmentId: environment, onSend }}>
      <ExpandedImageDialog
        key={src}
        preview={{
          images: [
            { src, name: detail ? `${sourceName} · ${detail}` : sourceName, mimeType: file.type },
          ],
          index: 0,
        }}
        frozen={{ file, id, sourceName, location: detail, startInComment }}
        onClose={onClose}
      />
    </MediaAnnotationContext>
  );
}
