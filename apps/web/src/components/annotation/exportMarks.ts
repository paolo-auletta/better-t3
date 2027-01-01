import { createCanvas, readImageColorSpace } from "~/lib/imageCanvas";
import { encodeCanvas } from "~/lib/imageCompression";
import { loadTextFont, markSpec, paintSpecs, type Mark } from "./marks";

type Size = { readonly width: number; readonly height: number };

/** Paints the marks over the original pixels; `null` when the browser cannot read or draw them. */
export async function paintOnImage(file: File, marks: ReadonlyArray<Mark>, size: Size) {
  await loadTextFont();
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(
    () => null,
  );
  if (!bitmap) return null;
  try {
    const colorSpace = await readImageColorSpace(file);
    const surface = createCanvas(bitmap.width, bitmap.height, colorSpace);
    if (!surface) return null;
    const { context } = surface;
    context.drawImage(bitmap, 0, 0);
    context.scale(bitmap.width / size.width, bitmap.height / size.height);
    paintSpecs(context, marks.map(markSpec));
    return { ...surface, colorSpace };
  } finally {
    bitmap.close();
  }
}

function annotatedFileName(name: string, mimeType: string): string {
  if (mimeType !== "image/png") return name;
  const dot = name.lastIndexOf(".");
  return `${dot > 0 ? name.slice(0, dot) : name}.png`;
}

export async function flattenImage(
  source: { readonly file: File; readonly name: string; readonly mimeType: string },
  marks: ReadonlyArray<Mark>,
  size: Size,
): Promise<File | null> {
  const surface = await paintOnImage(source.file, marks, size);
  if (!surface) return null;
  const mimeType =
    source.mimeType === "image/jpeg" || source.mimeType === "image/webp"
      ? source.mimeType
      : "image/png";
  const blob = await encodeCanvas(surface.canvas, surface.colorSpace, 0.92, mimeType);
  if (!blob) return null;
  return new File([blob], annotatedFileName(source.name, mimeType), {
    type: mimeType,
    lastModified: Date.now(),
  });
}
