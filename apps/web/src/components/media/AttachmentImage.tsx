import { useEffect, useRef, useState, type ComponentProps, type SyntheticEvent } from "react";
import { isHeicImageFile } from "../../lib/imageCompression";
import { cn } from "../../lib/utils";
import { MediaUnavailable } from "./MediaUnavailable";

type AttachmentImageProps = ComponentProps<"img"> & {
  name: string;
  mimeType?: string | undefined;
  allowLargeFile?: boolean;
  onDecodeError?: (cause: unknown) => void;
  /** Sizes the frame of an image that failed, which has no dimensions of its own. */
  unavailableClassName?: string;
};

// Keep import expressions outside hooks until React Compiler supports them.
const loadImageDecoder = () => import("../files/decodeImagePreview");

export function AttachmentImage({
  name,
  mimeType,
  allowLargeFile = false,
  onDecodeError,
  unavailableClassName,
  ...props
}: AttachmentImageProps) {
  const [failedSrc, setFailedSrc] = useState<string>();
  // A caller that handles the error shows its own state.
  const onError = props.onError ?? (() => setFailedSrc(props.src));
  if (failedSrc !== undefined && failedSrc === props.src) {
    return (
      <span
        role="img"
        aria-label={props.alt}
        className={cn("relative block size-full", unavailableClassName)}
      >
        <MediaUnavailable name={name} />
      </span>
    );
  }
  const fallback =
    isHeicImageFile({ name, type: mimeType ?? "" }) ||
    /\.tiff?$/i.test(name) ||
    /^image\/tiff$/i.test(mimeType ?? "");
  return fallback ? (
    <DecodedImage
      key={JSON.stringify([props.src, allowLargeFile])}
      {...props}
      onError={onError}
      name={name}
      mimeType={mimeType}
      allowLargeFile={allowLargeFile}
      {...(onDecodeError ? { onDecodeError } : {})}
    />
  ) : (
    <img {...props} onError={onError} />
  );
}

type DecodeAttempt = { readonly controller: AbortController; objectUrl?: string };

function DecodedImage({
  name,
  mimeType,
  src,
  onError,
  allowLargeFile,
  onDecodeError,
  ...props
}: Omit<AttachmentImageProps, "unavailableClassName">) {
  const [previewUrl, setPreviewUrl] = useState<string>();
  // One decode per mount; the parent keys this component by src.
  const decodeRef = useRef<DecodeAttempt | null>(null);

  // The browser cannot show HEIC or TIFF itself, so its load error starts the decode.
  const decode = (event: SyntheticEvent<HTMLImageElement>) => {
    if (decodeRef.current !== null || !src) return onError?.(event);
    const attempt: DecodeAttempt = { controller: new AbortController() };
    decodeRef.current = attempt;
    const { signal } = attempt.controller;
    void loadImageDecoder()
      .then(async ({ decodeImagePreview }) => {
        if (signal.aborted) return;
        const blob = await decodeImagePreview(
          src,
          /\.hei[cf]$/i.test(name) || /^image\/hei[cf]$/i.test(mimeType ?? ""),
          signal,
          allowLargeFile,
        );
        if (signal.aborted) return;
        attempt.objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(attempt.objectUrl);
      })
      .catch((cause: unknown) => {
        if (signal.aborted) return;
        if (onDecodeError) onDecodeError(cause);
        else onError?.(event);
      });
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the async decode and its blob URL live as long as this component
  useEffect(
    () => () => {
      const attempt = decodeRef.current;
      if (attempt === null) return;
      attempt.controller.abort();
      if (attempt.objectUrl) URL.revokeObjectURL(attempt.objectUrl);
    },
    [],
  );

  return <img {...props} src={previewUrl ?? src} onError={decode} />;
}
