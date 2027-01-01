import type { MediaAnnotationDestination } from "../chat/MediaAnnotationContext";
import { nextFileCommentId } from "../files/fileCommentAnnotations";
import type { AnnotationPage, Target } from "./annotationPage";
import { paintOnImage } from "./exportMarks";
import {
  loadTextFont,
  markBounds,
  markSpec,
  regionSpecs,
  type BoxMark,
  type Mark,
  type Rect,
  type Region,
} from "./marks";
import { crop, storeRegionAnnotation } from "./regionAnnotation";

/** A mark, or what is left of a long one, that still has to get in a picture. */
export type MarkPart = Target & { readonly mark: Mark };
const partOf = (mark: Mark): MarkPart => ({
  mark,
  frame: mark.frame,
  box: markBounds(mark),
});

/** What is annotated, and the chat it goes to. */
export interface DeliverySource {
  readonly destination: MediaAnnotationDestination;
  readonly page: AnnotationPage | undefined;
  readonly file: File | (() => Promise<File>);
  readonly marksOnly: boolean;
  readonly sourceName: string;
  readonly location: string | undefined;
  /** The content's size, in the marks' units, and how many of those make a screen pixel. */
  readonly view: { readonly width: number; readonly height: number };
  readonly scale: number;
  /** Gets a still to show while the page scrolls for its picture. */
  readonly onStill: (still: Blob | null) => void;
}

interface DeliveredComment {
  readonly region: Region & { readonly id: string; readonly label: string | null };
  readonly text: string;
  readonly send: boolean;
}

/** `lost`: the page dropped what these covers were on, so a picture would show what they hid. */
export type DeliveryFailure =
  | { readonly status: "lost"; readonly covers: ReadonlyArray<Mark> }
  | { readonly status: "failed" };

interface Delivered {
  readonly status: "added";
  readonly id: string;
  /** The marks the picture shows. */
  readonly shown: ReadonlyArray<Mark>;
  /** The parts it had no room for. */
  readonly left: ReadonlyArray<MarkPart>;
}

const FAILED = { status: "failed" } as const;
const isCover = (mark: Mark): mark is BoxMark => mark.kind === "cover";

async function lostCovers(page: AnnotationPage | undefined, marks: ReadonlyArray<Mark>) {
  const covers = marks.filter(isCover);
  if (!page?.lost || covers.length === 0) return [];
  const lost = await page.lost(covers.map(({ frame }) => frame));
  return covers.filter(({ frame }) => lost.includes(frame));
}

function overlaps(page: AnnotationPage, mark: BoxMark, region: Region) {
  const { frames } = page.state();
  const from = frames[mark.frame];
  const to = frames[region.frame];
  if (!from || !to) return false;
  const x = mark.box.x + from.x - to.x - region.box.x;
  const y = mark.box.y + from.y - to.y - region.box.y;
  return (
    x < region.box.width &&
    y < region.box.height &&
    x + mark.box.width > 0 &&
    y + mark.box.height > 0
  );
}

/** Every picture that reaches the chat is made here, so nothing under a cover gets past one check. */
async function deliver(
  source: DeliverySource,
  marks: ReadonlyArray<Mark>,
  comment: DeliveredComment | null,
  parts: ReadonlyArray<MarkPart>,
): Promise<Delivered | DeliveryFailure> {
  const { destination, page, marksOnly, view } = source;
  const region = comment?.region ?? null;
  const covers = await lostCovers(page, marks);
  if (covers.length > 0) return { status: "lost", covers };

  let shown = marks;
  let left: ReadonlyArray<MarkPart> = [];
  let canvas: HTMLCanvasElement | OffscreenCanvas;
  let rect: Rect;
  let where: string;
  if (page) {
    await loadTextFont();
    const outlined = region ? regionSpecs(region, "comment", source.scale, "picture") : [];
    const shot = await page.capture<Target & { readonly mark?: Mark }>(
      [...marks.map(markSpec), ...outlined],
      region ? [region] : parts,
      marks.map(partOf),
      region,
      source.onStill,
    );
    canvas = shot.canvas;
    shown = [...shot.shown].flatMap(({ mark }) => mark ?? []);
    left = region ? [] : (shot.left as ReadonlyArray<MarkPart>);
    rect = shot.region ?? { x: 0, y: 0, width: canvas.width, height: canvas.height };
    where = [
      // The name of an element can be the very text a cover hides.
      region && !marks.some((mark) => isCover(mark) && overlaps(page, mark, region))
        ? region.label
        : null,
      shot.note,
      shot.left.length > 0 &&
        (region ? "the region continues beyond it" : "continues in the next picture"),
    ]
      .filter(Boolean)
      .join(", ");
  } else {
    const file = typeof source.file === "function" ? await source.file() : source.file;
    const surface = await paintOnImage(file, marks, view);
    if (!surface) return FAILED;
    canvas = surface.canvas;
    const ratio = { x: canvas.width / view.width, y: canvas.height / view.height };
    rect = region
      ? {
          x: region.box.x * ratio.x,
          y: region.box.y * ratio.y,
          width: region.box.width * ratio.x,
          height: region.box.height * ratio.y,
        }
      : { x: 0, y: 0, width: canvas.width, height: canvas.height };
    where = source.location ?? "";
  }
  const { width, height } = canvas;
  rect = {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.max(1, Math.round(rect.width)),
    height: Math.max(1, Math.round(rect.height)),
  };
  // The page outlines the region itself, so its picture needs no second outline.
  const screenshot = crop(canvas, { width, height }, rect, region && !page ? "full" : "drawing");
  if (!screenshot) return FAILED;
  const pictured = !marksOnly || marks.length > 0;
  const place = region
    ? `top-left (${rect.x}, ${rect.y}), size ${rect.width}×${rect.height} in ${width}×${height} ${marksOnly ? "viewport" : "original"}${pictured ? `, outlined in the attached ${screenshot.width}×${screenshot.height} image` : ""}`
    : `user drawing over the full image, top-left (0, 0), size ${width}×${height}`;
  const address = page?.address?.() ?? source.sourceName;
  // A query can name the very person or key that a cover hides.
  const pageUrl =
    /^https?:/.test(address) && marks.some(isCover) ? address.replace(/[?#].*$/, "") : address;
  const id = region?.id ?? nextFileCommentId();
  const stored = await storeRegionAnnotation(
    destination.target,
    {
      id,
      pageUrl,
      pageTitle: pageUrl.split(/[\\/]/).pop() || pageUrl,
      comment: `${comment ? `${comment.text.trim()}\n` : ""}[${where ? `${where}, ` : ""}${place}]`,
      regions: [{ id, rect }],
      elements: [],
      strokes: [],
      styleChanges: [],
      createdAt: new Date().toISOString(),
      screenshot: pictured ? screenshot : null,
    },
    { onSend: comment?.send ? destination.onSend : undefined, keepFocus: region !== null },
  );
  return stored ? { status: "added", id, shown, left } : FAILED;
}

/** Adds a comment to the chat with a picture of what it is about. */
export const deliverComment = (
  source: DeliverySource,
  marks: ReadonlyArray<Mark>,
  comment: DeliveredComment,
) => deliver(source, marks, comment, []).catch(() => FAILED);

/**
 * Adds the marks that are not in the chat yet. One picture holds only so much of a long page, so the
 * rest goes in the next; `onAdded` hears which marks each one settles.
 */
export async function deliverDrawing(
  source: DeliverySource,
  marks: ReadonlyArray<Mark>,
  sent: ReadonlyMap<Mark, unknown>,
  onAdded: (marks: ReadonlyArray<Mark>, id: string) => void,
): Promise<{ readonly status: "added" } | DeliveryFailure> {
  const added = new Set(sent.keys());
  let parts: ReadonlyArray<MarkPart> = marks.filter((mark) => !added.has(mark)).map(partOf);
  while (parts.length > 0) {
    const result = await deliver(source, marks, null, parts).catch(() => FAILED);
    if (result.status !== "added") return result;
    const left = result.left.filter(({ mark }) => !result.shown.includes(mark));
    if (left.length === parts.length && left.every((part) => parts.includes(part))) return FAILED;
    parts = left;
    const settled = marks.filter(
      (mark) =>
        result.shown.includes(mark) ||
        (!added.has(mark) && !left.some((part) => part.mark === mark)),
    );
    for (const mark of settled) added.add(mark);
    onAdded(settled, result.id);
  }
  return { status: "added" };
}
