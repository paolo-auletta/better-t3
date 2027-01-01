import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  pictureGrid,
  union,
  type AnnotationPage,
  type Frame,
  type PageCapture,
  type PageSpot,
  type PageState,
  type Target,
} from "../annotation/annotationPage";
import { paintSpecs, type MarkSpec, type Point, type Rect, type Region } from "../annotation/marks";

/** Where the viewer has put everything, in screen pixels. */
interface PdfLayout {
  readonly pdf: PDFDocumentProxy;
  readonly src: string;
  readonly root: HTMLElement;
  readonly scroll: HTMLElement;
  readonly layer: HTMLElement;
  /** Covers what the viewer shows of the document, without its scrollbar. */
  readonly host: HTMLElement;
  readonly viewport: { readonly width: number; readonly height: number };
  /** Screen pixels per PDF point. */
  readonly scale: number;
  readonly width: number;
  readonly left: number;
  readonly offsets: readonly number[];
  readonly ratios: readonly number[];
  readonly current: number;
}

const MAX_PAGES = 4;
/** More pages on top of each other would be too small to read. */
const MAX_STACKED = 2;
const MAX_PICTURE_WIDTH = 1600;
const MARGIN = 12;
/** A page this many times taller than it is wide gets a picture of its own, of the part that counts. */
const TALL = 3;

const frameId = (index: number) => `pdf-${index}`;
const pageOf = (frame: string) => Number(frame.slice(4));
/** The version an asset's address names. A renewed address of the same file keeps it. */
export function fileRevision(src: string) {
  const query = new URLSearchParams(src.split("?")[1]);
  return query.get("file-revision") ?? query.get("workspace-revision") ?? "";
}

/** The document each mounted viewer shows, by its root element. */
export const pdfPages = new WeakMap<Element, PdfPage>();

/**
 * An open PDF as a surface to annotate. Marks are in PDF points from the top left of their page, so
 * they stay on what they point at however the document is scrolled, zoomed or resized.
 */
export class PdfPage implements AnnotationPage {
  layout: PdfLayout | null = null;
  /** Told when the viewer goes away with the document. */
  onGone: (() => void) | null = null;
  private readonly listeners = new Set<() => void>();
  private current: PageState = { version: 0, width: 1, height: 1, frames: {} };

  readonly state = () => this.current;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    this.update();
    return () => void this.listeners.delete(listener);
  };
  /** Which version of the file this is, so marks on another one do not come back on it. */
  readonly revision = () =>
    `${this.layout?.pdf.fingerprints[0]}:${fileRevision(this.layout?.src ?? "")}`;
  readonly home = () => frameId(this.layout?.current ?? 0);
  readonly owns = (node: Node) => this.layout?.root.contains(node) ?? false;

  readonly layer = {
    element: () => this.layout?.layer ?? null,
    place: (frame: string) => {
      const { layout } = this;
      const index = pageOf(frame);
      const ratio = layout?.ratios[index];
      if (!layout || ratio === undefined) return null;
      const { width, left, offsets, scale } = layout;
      return {
        box: { x: left, y: offsets[index]!, width, height: width * ratio },
        viewBox: `0 0 ${width / scale} ${(width * ratio) / scale}`,
      };
    },
  };

  /** Keeps up with the viewer. Only an annotated document has anyone listening. */
  attach(root: HTMLElement) {
    pdfPages.set(root, this);
    return () => {
      pdfPages.delete(root);
      this.layout = null;
      this.onGone?.();
    };
  }

  place(layout: PdfLayout | null) {
    if (layout?.pdf !== this.layout?.pdf) this.onGone?.();
    this.layout = layout;
    if (this.listeners.size > 0) this.update();
  }

  private update() {
    const { layout } = this;
    if (!layout) return;
    const { viewport, scroll, scale, left, offsets, ratios } = layout;
    const width = viewport.width / scale;
    const height = viewport.height / scale;
    const scrollX = scroll.scrollLeft / scale;
    const scrollY = scroll.scrollTop / scale;
    const screen = { left: 0, top: 0, right: width, bottom: height, width, height };
    const x = left / scale - scrollX;
    const old = this.current;
    const first = old.frames[frameId(0)];
    const at = (index: number) => offsets[index]! / scale - scrollY;
    const lastIndex = ratios.length - 1;
    if (
      old.width === width &&
      old.height === height &&
      first?.x === x &&
      first.y === at(0) &&
      old.frames[frameId(lastIndex)]?.y === at(lastIndex)
    )
      return;
    const frames: Record<string, Frame> = {};
    for (let index = 0; index < ratios.length; index++)
      frames[frameId(index)] = { x, y: at(index), ...screen, scrollX, scrollY };
    this.current = { version: old.version + 1, width, height, frames };
    for (const listener of this.listeners) listener();
  }

  // The app draws the marks, in `layer`.
  show() {}

  locate({ x, y }: Point): Promise<PageSpot | null> {
    const { layout } = this;
    if (!layout) return Promise.resolve(null);
    const { scroll, scale, offsets, ratios, layer } = layout;
    const top = scroll.scrollTop + y * scale;
    // The space between two pages belongs to the nearer one.
    let index = 0;
    while (index + 1 < ratios.length && offsets[index + 1]! - 8 <= top) index += 1;
    const origin = scroll.getBoundingClientRect();
    const text = layer.ownerDocument
      .elementsFromPoint(origin.left + x * scale, origin.top + y * scale)
      .find((node) => node.matches('[data-pdf-text-layer] span[role="presentation"]'));
    const box = text?.getBoundingClientRect();
    const words = text?.textContent?.replace(/\s+/g, " ").trim();
    return Promise.resolve({
      frame: frameId(index),
      element:
        box && words
          ? {
              rect: {
                x: (box.left - origin.left) / scale - 2,
                y: (box.top - origin.top) / scale - 2,
                width: box.width / scale + 4,
                height: box.height / scale + 4,
              },
              label: JSON.stringify(words.length > 80 ? `${words.slice(0, 79)}…` : words),
            }
          : null,
    });
  }

  scroll(_: Point, dx: number, dy: number) {
    const { layout } = this;
    layout?.scroll.scrollBy({
      left: dx * layout.scale,
      top: dy * layout.scale,
      behavior: "instant",
    });
  }

  /** The viewer zooms around the pointer itself. */
  readonly zoom = (event: WheelEvent) => {
    this.layout?.scroll.dispatchEvent(new WheelEvent("wheel", event));
  };

  dispose() {}

  /** Paints pages from the document, so a picture never depends on what is scrolled into view. */
  async capture<T extends Target>(
    specs: ReadonlyArray<MarkSpec>,
    targets: ReadonlyArray<T>,
    marks: ReadonlyArray<T>,
    region: Region | null,
  ): Promise<PageCapture<T>> {
    const { layout } = this;
    if (!layout) throw new Error("The document is closed");
    const { pdf, scale, offsets, ratios } = layout;
    const width = layout.width / scale;
    const top = (index: number) => offsets[index]! / scale;
    const bottom = (index: number) => top(index) + width * ratios[index]!;
    const lastPage = ratios.length - 1;
    const inDocument = ({ frame, box }: Target): Rect => ({
      ...box,
      y: box.y + top(pageOf(frame)),
    });
    /** The pages a target is on. One in the space between two pages goes with the next. */
    const pagesOf = (target: Target) => {
      const box = inDocument(target);
      let from = 0;
      while (from < lastPage && bottom(from) <= box.y) from += 1;
      let to = from;
      while (to < lastPage && top(to + 1) < box.y + box.height) to += 1;
      return { from, to, box };
    };

    // Pages that one mark crosses stay together, as they are on the screen.
    const runs: Array<{ from: number; to: number; box: Rect }> = [];
    const left: T[] = [];
    const isTall = ({ from, to }: { from: number; to: number }) =>
      bottom(to) - top(from) > TALL * width;
    const queue = targets.toSorted((a, b) => pagesOf(a).from - pagesOf(b).from);
    // Grows while it runs: what is left of a long mark waits for its turn.
    for (const [index, target] of queue.entries()) {
      const { from, to: end, box } = pagesOf(target);
      const last = runs.at(-1);
      const to = Math.min(end, from + MAX_STACKED - 1);
      const joins = !!last && from <= last.to && to - last.from < MAX_STACKED;
      const pages = runs.reduce((sum, run) => sum + run.to - run.from + 1, 0);
      const more = joins ? Math.max(0, to - last.to) : to - from + 1;
      if (
        last &&
        more > 0 &&
        (pages + more > MAX_PAGES || isTall({ from, to }) || runs.some(isTall))
      ) {
        left.push(target);
        continue;
      }
      if (to < end) {
        // A long mark goes on next to the pages it starts on.
        const rest = box.y + box.height - top(to + 1);
        const later = queue.findIndex((next, at) => at > index && pagesOf(next).from > to);
        queue.splice(later < 0 ? queue.length : later, 0, {
          ...target,
          box: { ...target.box, y: top(to + 1) - top(pageOf(target.frame)), height: rest },
        });
        box.height -= rest;
      }
      if (joins) {
        last.to = Math.max(last.to, to);
        last.box = union(last.box, box);
      } else runs.push({ from, to, box });
    }

    const pictures = runs.map(({ from, to, box }) => {
      let page = { x: 0, y: top(from), width, height: bottom(to) - top(from) };
      if (from === to && isTall({ from, to })) {
        const start = Math.max(page.y, box.y - width / 2);
        const end = Math.min(page.y + page.height, box.y + box.height + width / 2);
        page = { ...page, y: start, height: Math.max(1, end - start) };
      }
      // What was drawn in the margin is in the picture too.
      const around = {
        x: box.x - MARGIN,
        y: box.y - MARGIN,
        width: box.width + 2 * MARGIN,
        height: box.height + 2 * MARGIN,
      };
      const inside = union(page, box).width <= width && union(page, box).height <= page.height;
      return { from, to, area: inside ? page : union(page, around) };
    });
    const ratio = Math.min(
      2,
      ...pictures.map(({ area }) => Math.min(MAX_PICTURE_WIDTH / area.width, 6000 / area.height)),
    );
    const { canvas, context, columns, cells } = pictureGrid(
      pictures.map(({ area }) => ({ width: area.width * ratio, height: area.height * ratio })),
    );
    let place: Rect | null = null;
    for (const [index, { from, to, area }] of pictures.entries()) {
      const cell = cells[index]!;
      const pages = Array.from({ length: to - from + 1 }, (_, offset) => {
        const page = from + offset;
        const start = Math.max(top(page), area.y);
        return { page, start, end: Math.min(bottom(page), area.y + area.height) };
      }).filter(({ start, end }) => end > start);
      const painted = await Promise.all(
        pages.map(({ page, start, end }) =>
          paintPage(pdf, page, width * ratio, (start - top(page)) * ratio, (end - start) * ratio),
        ),
      );
      context.save();
      context.beginPath();
      context.rect(cell.x, cell.y, area.width * ratio, area.height * ratio);
      context.clip();
      context.translate(cell.x, cell.y);
      context.scale(ratio, ratio);
      context.translate(-area.x, -area.y);
      painted.forEach((page, offset) => {
        const { start, end } = pages[offset]!;
        context.drawImage(page, 0, start, width, end - start);
        page.width = 0;
      });
      for (const spec of specs) {
        const y = top(pageOf(spec.frame));
        context.translate(0, y);
        paintSpecs(context, [spec]);
        context.translate(0, -y);
      }
      context.restore();
      if (!region || place) continue;
      const box = inDocument(region);
      const start = { x: Math.max(area.x, box.x), y: Math.max(area.y, box.y) };
      place = {
        x: cell.x + (start.x - area.x) * ratio,
        y: cell.y + (start.y - area.y) * ratio,
        width: Math.max(1, Math.min(area.x + area.width, box.x + box.width) - start.x) * ratio,
        height: Math.max(1, Math.min(area.y + area.height, box.y + box.height) - start.y) * ratio,
      };
    }
    const shown = new Set(
      marks.filter((mark) => {
        const box = inDocument(mark);
        return pictures.some(({ area }) => {
          const both = union(area, box);
          return both.width <= area.width + 1 && both.height <= area.height + 1;
        });
      }),
    );
    const numbers = runs.map(({ from, to }) =>
      from === to ? `${from + 1}` : `${from + 1}–${to + 1}`,
    );
    const single = numbers.length === 1 && runs[0]!.from === runs[0]!.to;
    return {
      canvas,
      region: place,
      shown,
      left: left.filter((target) => !shown.has(target)),
      note: `${single ? (isTall(runs[0]!) ? "part of page" : "page") : "pages"} ${numbers.join(", ")} of ${pdf.numPages}${numbers.length > 1 ? `, ${columns} per row` : ""}`,
    };
  }
}

/** Paints a page, or the part of it from `top` on, `width` pixels wide. */
async function paintPage(
  pdf: PDFDocumentProxy,
  index: number,
  width: number,
  top: number,
  height: number,
) {
  const page = await pdf.getPage(index + 1);
  const scale = width / page.getViewport({ scale: 1 }).width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.max(1, Math.round(height));
  const viewport = page.getViewport({ scale, offsetY: -top });
  await page.render({ canvas, viewport, background: "white" }).promise;
  return canvas;
}
