import type { PreviewAnnotationPoint, PreviewAnnotationRect } from "@t3tools/contracts/ipc";

import handFontUrl from "~/assets/excalifont/Excalifont-Regular.woff2?url";

export type Point = PreviewAnnotationPoint;
export type Rect = PreviewAnnotationRect;

export const PAGE_FRAME = "page";

interface MarkStyle {
  readonly id: number;
  /** What the mark scrolls with: the whole content, or one scrolling area inside a web page. */
  readonly frame: string;
  readonly color: string;
  readonly width: number;
}
export type InkMark = MarkStyle & {
  readonly kind: "pen" | "highlight";
  readonly points: ReadonlyArray<Point>;
};
export type LineMark = MarkStyle & {
  readonly kind: "arrow" | "line";
  readonly from: Point;
  readonly to: Point;
};
export type BoxMark = MarkStyle & {
  readonly kind: "rect" | "ellipse" | "cover";
  readonly box: Rect;
  /** The size of a cover's frame when it was drawn. */
  readonly frameSize?: readonly [number, number] | undefined;
};
export type TextMark = MarkStyle & {
  readonly kind: "text";
  readonly text: string;
  /** Font size; `width` is unused, a label's weight follows its size. */
  readonly size: number;
  readonly at: Point;
  readonly maxWidth: number;
};
export type Mark = InkMark | LineMark | BoxMark | TextMark;
export type ShapeKind = LineMark["kind"] | BoxMark["kind"];

/** Labels are handwritten, in Excalidraw's font, bundled so it also works offline and inside web pages. */
export const TEXT_FONT_FAMILY = "T3 Excalifont";
/** Not the system font: Apple's spaces its letters by size, so lines would break anew at each zoom. */
const UI_FONT = '"Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif';
export const TEXT_FONT = `"${TEXT_FONT_FAMILY}", ${UI_FONT}`;
export const TEXT_WEIGHT = 400;
export const TEXT_LINE_HEIGHT = 1.25;
const HIGHLIGHT_OPACITY = 0.4;

const textFont = (size: number) => `${TEXT_WEIGHT} ${size}px ${TEXT_FONT}`;
const pinFont = (size: number) => `600 ${size}px ${UI_FONT}`;

let handFontBytes: Promise<ArrayBuffer | null> | null = null;
const handFonts = new WeakMap<Document, Promise<ArrayBuffer | null>>();
let handFontLoaded = false;

/**
 * The font's bytes, once it can draw in `target`. Canvas does not wait for a font, so a picture awaits
 * this first. `null` when it cannot be read: labels then keep the fallback font.
 */
export function loadTextFont(target: Document = document): Promise<ArrayBuffer | null> {
  handFontBytes ??= fetch(handFontUrl)
    .then((response) => (response.ok ? response.arrayBuffer() : null))
    .catch(() => null);
  let loading = handFonts.get(target);
  if (!loading) {
    loading = handFontBytes
      .then(async (bytes) => {
        if (!bytes) return null;
        // A window takes only faces made by its own `FontFace`.
        const Face = target.defaultView?.FontFace ?? FontFace;
        target.fonts.add(await new Face(TEXT_FONT_FAMILY, bytes).load());
        if (target === document) handFontLoaded = true;
        return bytes;
      })
      .catch(() => null);
    handFonts.set(target, loading);
  }
  // Labels are measured in this document, whichever one shows them.
  return target === document ? loading : loadTextFont().then(() => loading);
}

/** For `useSyncExternalStore`: labels drawn before the font arrived are drawn again with it. */
export function subscribeTextFont(listener: () => void, target: Document = document) {
  let live = true;
  void loadTextFont(target).then(() => live && listener());
  return () => {
    live = false;
  };
}
export const textFontReady = () => handFontLoaded;
export const textOutlineWidth = (size: number) => size / 7;

/** The outline that keeps a label readable whatever is behind it. */
export function textOutline(color: string): string {
  const value = Number.parseInt(color.slice(1), 16);
  const luminance =
    (0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255;
  return luminance > 0.6 ? "rgba(0,0,0,0.65)" : "rgba(255,255,255,0.9)";
}

let measuring: CanvasRenderingContext2D | null = null;
function measure(font: string) {
  measuring ??= document.createElement("canvas").getContext("2d");
  if (measuring) {
    measuring.font = font;
    measuring.direction = "ltr";
  }
  return measuring;
}

export interface TextLayout {
  readonly lines: ReadonlyArray<string>;
  /** From where to where each line has letters. */
  readonly spans: ReadonlyArray<{ readonly left: number; readonly right: number }>;
  readonly width: number;
  readonly height: number;
  /** From the top of a line to its baseline, placed as CSS places it. */
  readonly baseline: number;
}

/** The look of a label where it breaks into lines, both in the box it is typed in and to measure it. */
export const TEXT_FLOW = {
  direction: "ltr",
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
  letterSpacing: "normal",
  lineHeight: TEXT_LINE_HEIGHT,
  textSpacingTrim: "space-all",
} as const;

let flow: HTMLElement | null = null;

/** Lets the browser break the lines, so a finished label has the ones it had while it was typed. */
function breakLines(text: string, { size, maxWidth }: TextMark) {
  if (!flow) {
    flow = document.createElement("div");
    flow.ariaHidden = "true";
    Object.assign(flow.style, TEXT_FLOW, {
      position: "fixed",
      left: "0",
      top: "0",
      width: "max-content",
      visibility: "hidden",
      contain: "layout style paint",
    });
  }
  flow.style.font = textFont(size);
  flow.style.lineHeight = `${TEXT_LINE_HEIGHT}`;
  flow.style.maxWidth = `${maxWidth}px`;
  flow.textContent = text;
  document.body.append(flow);
  const range = document.createRange();
  const node = flow.firstChild;
  const lines = [""];
  let top: number | null = null;
  const spans = [{ left: Infinity, right: 0 }];
  if (node) {
    for (const { segment, index } of graphemes.segment(text)) {
      range.setStart(node, index);
      range.setEnd(node, index + segment.length);
      const rect = range.getBoundingClientRect();
      // Spaces hang at the end of the line before them.
      if (segment.trim()) {
        if (top !== null && rect.top > top + size / 2) {
          top = null;
          lines.push("");
          spans.push({ left: Infinity, right: 0 });
        }
        top ??= rect.top;
        const span = spans.at(-1)!;
        span.left = Math.min(span.left, rect.left);
        span.right = Math.max(span.right, rect.right);
      }
      lines[lines.length - 1] += segment;
    }
  }
  flow.remove();
  return lines.map((line, index) => ({ text: line.trimEnd(), ...spans[index]! }));
}
const graphemes = new Intl.Segmenter();

const layouts = new WeakMap<TextMark, TextLayout>();

export function layoutText(mark: TextMark): TextLayout {
  const known = layouts.get(mark);
  if (known) return known;
  const context = measure(textFont(mark.size));
  const lines = mark.text
    .split("\n")
    .flatMap((text) => (text.trim() ? breakLines(text, mark) : [{ text: "", left: 0, right: 0 }]));
  const metrics = context?.measureText("");
  const ascent = metrics?.fontBoundingBoxAscent ?? mark.size * 0.95;
  const descent = metrics?.fontBoundingBoxDescent ?? mark.size * 0.25;
  const lineHeight = mark.size * TEXT_LINE_HEIGHT;
  const layout = {
    lines: lines.map(({ text }) => text),
    spans: lines,
    width: Math.max(mark.size / 2, ...lines.map(({ right }) => right)),
    height: lines.length * lineHeight,
    baseline: (lineHeight - ascent - descent) / 2 + ascent,
  };
  // Measured in the fallback font until the hand font draws, so measured again after.
  if (handFontLoaded) layouts.set(mark, layout);
  return layout;
}

const round = (value: number) => Math.round(value * 100) / 100;

function inkPath(points: ReadonlyArray<Point>): string {
  const first = points[0]!;
  // A tap leaves a dot: a round cap on a line too short to see.
  if (points.length === 1) return `M${round(first.x)} ${round(first.y)}l.01 0`;
  let path = `M${round(first.x)} ${round(first.y)}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index]!;
    const next = points[index + 1]!;
    path += `Q${round(point.x)} ${round(point.y)} ${round((point.x + next.x) / 2)} ${round((point.y + next.y) / 2)}`;
  }
  const last = points.at(-1)!;
  return `${path}L${round(last.x)} ${round(last.y)}`;
}

function linePath(mark: LineMark): string {
  const { from, to } = mark;
  const line = `M${round(from.x)} ${round(from.y)}L${round(to.x)} ${round(to.y)}`;
  if (mark.kind === "line") return line;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const head = Math.min(mark.width * 4.5, length * 0.65);
  const wing = (offset: number) =>
    `${round(to.x - head * Math.cos(angle + offset))} ${round(to.y - head * Math.sin(angle + offset))}`;
  return `${line}M${wing(-Math.PI / 7)}L${round(to.x)} ${round(to.y)}L${wing(Math.PI / 7)}`;
}

function boxPath({ kind, box, width: stroke }: BoxMark): string {
  const { x, y, width, height } = box;
  // Square corners, so nothing shows past them.
  if (kind === "cover")
    return `M${round(x)} ${round(y)}h${round(width)}v${round(height)}h${round(-width)}Z`;
  if (kind === "ellipse") {
    const rx = width / 2;
    const ry = height / 2;
    return `M${round(x)} ${round(y + ry)}a${round(rx)} ${round(ry)} 0 1 0 ${round(width)} 0a${round(rx)} ${round(ry)} 0 1 0 ${round(-width)} 0Z`;
  }
  return roundedPath(box, stroke * 1.5);
}

function roundedPath({ x, y, width, height }: Rect, radius: number): string {
  const r = round(Math.min(radius, width / 2, height / 2));
  return `M${round(x + r)} ${round(y)}h${round(width - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${round(height - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${round(2 * r - width)}a${r} ${r} 0 0 1 ${-r} ${-r}v${round(2 * r - height)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
}

const paths = new WeakMap<Mark, string>();

/** The outline of every mark but text, as one SVG path for the screen, the page and the export. */
function markPath(mark: Exclude<Mark, TextMark>): string {
  const known = paths.get(mark);
  if (known !== undefined) return known;
  const path =
    "points" in mark ? inkPath(mark.points) : "box" in mark ? boxPath(mark) : linePath(mark);
  paths.set(mark, path);
  return path;
}

export function boxBetween(from: Point, to: Point): Rect {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(from.x - to.x),
    height: Math.abs(from.y - to.y),
  };
}

function insideRect({ x, y }: Point, rect: Rect, margin = 0): boolean {
  return (
    x >= rect.x - margin &&
    x <= rect.x + rect.width + margin &&
    y >= rect.y - margin &&
    y <= rect.y + rect.height + margin
  );
}

/** The geometry's box, without the thickness of its line. */
export function markBox(mark: Mark): Rect {
  if (mark.kind === "text") {
    const { width, height } = layoutText(mark);
    return { x: mark.at.x, y: mark.at.y, width, height };
  }
  if ("box" in mark) return mark.box;
  const points = "points" in mark ? mark.points : [mark.from, mark.to];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The middle of the mark, or where that is empty, the ink or the line of text nearest to it. */
export function markMiddle(mark: Mark): Point {
  const box = markBox(mark);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const candidates =
    mark.kind === "text"
      ? layoutText(mark).spans.flatMap(({ left, right }, index) =>
          right > left
            ? [
                {
                  x: mark.at.x + (left + right) / 2,
                  y: mark.at.y + (index + 0.5) * mark.size * TEXT_LINE_HEIGHT,
                },
              ]
            : [],
        )
      : "points" in mark
        ? mark.points
        : [];
  const away = (point: Point) => Math.hypot(point.x - middle.x, point.y - middle.y);
  return candidates.reduce(
    (near, point) => (away(point) < away(near) ? point : near),
    candidates[0] ?? middle,
  );
}

/** Everything the mark paints, arrowheads and line thickness included. */
export function markBounds(mark: Mark): Rect {
  const box = markBox(mark);
  const pad =
    mark.kind === "text"
      ? textOutlineWidth(mark.size)
      : mark.kind === "arrow"
        ? mark.width * 2.5
        : mark.kind === "cover"
          ? 0
          : mark.width / 2;
  return {
    x: box.x - pad,
    y: box.y - pad,
    width: box.width + pad * 2,
    height: box.height + pad * 2,
  };
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Corner points that follow a mark's line closely enough to measure distances to it. */
function outline(mark: Exclude<Mark, TextMark>): ReadonlyArray<Point> {
  if ("points" in mark) return mark.points;
  if ("from" in mark) return [mark.from, mark.to];
  const { x, y, width, height } = mark.box;
  if (mark.kind !== "ellipse")
    return [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
      { x, y },
    ];
  return Array.from({ length: 49 }, (_, index) => {
    const angle = (index / 48) * Math.PI * 2;
    return {
      x: x + (width / 2) * (1 + Math.cos(angle)),
      y: y + (height / 2) * (1 + Math.sin(angle)),
    };
  });
}

export function hitsMark(mark: Mark, point: Point, margin: number): boolean {
  if (!insideRect(point, markBounds(mark), margin)) return false;
  if (mark.kind === "text" || mark.kind === "cover") return true;
  const reach = mark.width / 2 + margin;
  const points = outline(mark);
  if (points.length === 1)
    return Math.hypot(point.x - points[0]!.x, point.y - points[0]!.y) <= reach;
  for (let index = 1; index < points.length; index += 1) {
    if (segmentDistance(point, points[index - 1]!, points[index]!) <= reach) return true;
  }
  return false;
}

export function moveMark(mark: Mark, dx: number, dy: number): Mark {
  const move = (point: Point) => ({ x: point.x + dx, y: point.y + dy });
  if (mark.kind === "text") return { ...mark, at: move(mark.at) };
  if ("points" in mark) return { ...mark, points: mark.points.map(move) };
  if ("box" in mark) return { ...mark, box: { ...mark.box, ...move(mark.box) } };
  return { ...mark, from: move(mark.from), to: move(mark.to) };
}

export type Handle = "from" | "to" | "nw" | "ne" | "sw" | "se" | "e" | "w";

export function markHandles(mark: Mark): ReadonlyArray<Point & { readonly handle: Handle }> {
  if ("from" in mark)
    return [
      { ...mark.from, handle: "from" },
      { ...mark.to, handle: "to" },
    ];
  const { x, y, width, height } = markBox(mark);
  return [
    { x, y, handle: "nw" },
    { x: x + width, y, handle: "ne" },
    { x, y: y + height, handle: "sw" },
    { x: x + width, y: y + height, handle: "se" },
    // The sides of a label set where its lines break.
    ...(mark.kind === "text"
      ? ([
          { x, y: y + height / 2, handle: "w" },
          { x: x + width, y: y + height / 2, handle: "e" },
        ] as const)
      : []),
  ];
}

/** Turns a line to the nearest eighth of a turn, or evens out a box's sides. */
export function constrain(from: Point, to: Point, kind: ShapeKind | "pen"): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (kind === "rect" || kind === "ellipse" || kind === "cover") {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: from.x + (dx < 0 ? -side : side), y: from.y + (dy < 0 ? -side : side) };
  }
  const angle = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI) / 4;
  const length = dx * Math.cos(angle) + dy * Math.sin(angle);
  return { x: from.x + length * Math.cos(angle), y: from.y + length * Math.sin(angle) };
}

export const MIN_TEXT_SIZE = 6;

export interface Edges {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Shortens the way from `from` to `to` so it ends inside the edges, in the same direction. */
function shorten(from: Point, to: Point, { left, top, right, bottom }: Edges): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const part = Math.min(
    1,
    ...[
      (dx < 0 ? left - from.x : right - from.x) / dx,
      (dy < 0 ? top - from.y : bottom - from.y) / dy,
    ]
      // From beyond an edge there is no room to keep to.
      .filter((share) => share > 0),
  );
  return { x: from.x + dx * part, y: from.y + dy * part };
}

/** `room` is how far what keeps its proportions can grow, since that follows only one direction. */
export function resizeMark(
  mark: Mark,
  handle: Handle,
  to: Point,
  even: boolean,
  room: Edges,
): Mark {
  if ("from" in mark) {
    const fixed = handle === "from" ? mark.to : mark.from;
    const end = even ? shorten(fixed, constrain(fixed, to, mark.kind), room) : to;
    return handle === "from" ? { ...mark, from: end } : { ...mark, to: end };
  }
  if (handle === "from" || handle === "to") return mark;
  const box = markBox(mark);
  if (handle === "e" || handle === "w") {
    if (mark.kind !== "text") return mark;
    const right = box.x + box.width;
    const maxWidth = Math.max(mark.size * 2, handle === "e" ? to.x - box.x : right - to.x);
    const wrapped = { ...mark, maxWidth };
    return handle === "e"
      ? wrapped
      : { ...wrapped, at: { ...mark.at, x: right - layoutText(wrapped).width } };
  }
  const fixed = {
    x: handle === "nw" || handle === "sw" ? box.x + box.width : box.x,
    y: handle === "nw" || handle === "ne" ? box.y + box.height : box.y,
  };
  if ("box" in mark)
    return {
      ...mark,
      box: boxBetween(fixed, even ? shorten(fixed, constrain(fixed, to, mark.kind), room) : to),
    };
  // Handwriting and labels keep their proportions, so neither can be squashed.
  const span = Math.hypot(box.width, box.height) || 1;
  const fits = Math.min(
    (fixed.x === box.x ? room.right - fixed.x : fixed.x - room.left) / (box.width || 1),
    (fixed.y === box.y ? room.bottom - fixed.y : fixed.y - room.top) / (box.height || 1),
  );
  const scale = Math.max(
    mark.kind === "text" ? MIN_TEXT_SIZE / mark.size : 0.05,
    Math.min(Math.max(1, fits), Math.hypot(to.x - fixed.x, to.y - fixed.y) / span),
  );
  if (mark.kind === "text") {
    const scaled = { ...mark, size: mark.size * scale, maxWidth: mark.maxWidth * scale };
    const next = layoutText(scaled);
    return {
      ...scaled,
      at: {
        x: fixed.x === box.x ? box.x : fixed.x - next.width,
        y: fixed.y === box.y ? box.y : fixed.y - next.height,
      },
    };
  }
  return {
    ...mark,
    points: mark.points.map((point) => ({
      x: fixed.x + (point.x - fixed.x) * scale,
      y: fixed.y + (point.y - fixed.y) * scale,
    })),
  };
}

/**
 * Rubs along `from`–`to`. Handwriting loses only what the eraser touched; a shape or a label is one
 * thing, so touching it removes it. Returns the same array when nothing was touched.
 */
export function eraseMarks(
  marks: ReadonlyArray<Mark>,
  frame: string,
  from: Point,
  to: Point,
  radius: number,
  nextId: () => number,
): ReadonlyArray<Mark> {
  let changed = false;
  const next = marks.flatMap((mark): ReadonlyArray<Mark> => {
    if (mark.frame !== frame) return [mark];
    const bounds = markBounds(mark);
    const sweep = boxBetween(from, to);
    if (
      sweep.x - radius > bounds.x + bounds.width ||
      sweep.x + sweep.width + radius < bounds.x ||
      sweep.y - radius > bounds.y + bounds.height ||
      sweep.y + sweep.height + radius < bounds.y
    )
      return [mark];
    if (!("points" in mark)) {
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / radius));
      for (let step = 0; step <= steps; step += 1) {
        const point = {
          x: from.x + ((to.x - from.x) * step) / steps,
          y: from.y + ((to.y - from.y) * step) / steps,
        };
        if (!hitsMark(mark, point, radius)) continue;
        changed = true;
        return [];
      }
      return [mark];
    }
    const reach = radius + mark.width / 2;
    const touched = (point: Point) => segmentDistance(point, from, to) < reach;
    const runs: Point[][] = [[]];
    let hit = false;
    const add = (point: Point) => {
      if (!touched(point)) return void runs.at(-1)!.push(point);
      hit = true;
      if (runs.at(-1)!.length > 0) runs.push([]);
    };
    mark.points.forEach((point, index) => {
      const previous = mark.points[index - 1];
      if (previous) {
        // A straight stretch has few points, so it needs more of them where it is cut.
        const steps = Math.ceil(
          Math.hypot(point.x - previous.x, point.y - previous.y) / (reach / 2),
        );
        for (let step = 1; step < steps; step += 1) {
          const between = {
            x: previous.x + ((point.x - previous.x) * step) / steps,
            y: previous.y + ((point.y - previous.y) * step) / steps,
          };
          if (segmentDistance(between, from, to) < reach * 2) add(between);
        }
      }
      add(point);
    });
    if (!hit) return [mark];
    changed = true;
    return runs.flatMap((points) => (points.length > 1 ? [{ ...mark, id: nextId(), points }] : []));
  });
  return changed ? next : marks;
}

export function restyleMark(
  mark: Mark,
  style: { readonly color?: string; readonly width?: number; readonly size?: number },
): Mark {
  if (mark.kind === "text")
    return { ...mark, color: style.color ?? mark.color, size: style.size ?? mark.size };
  return { ...mark, color: style.color ?? mark.color, width: style.width ?? mark.width };
}

type Paint = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function paintSpecs(context: Paint, specs: ReadonlyArray<MarkSpec>) {
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const spec of specs) {
    if ("path" in spec) {
      const path = new Path2D(spec.path);
      context.globalAlpha = spec.opacity;
      if (spec.fill) {
        context.fillStyle = spec.color;
        // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- a canvas, not an array
        context.fill(path);
        context.globalAlpha = 1;
        continue;
      }
      context.strokeStyle = spec.color;
      context.lineWidth = spec.width;
      context.stroke(path);
      context.globalAlpha = 1;
      continue;
    }
    context.font = spec.font;
    context.textAlign = "left";
    context.direction = "ltr";
    context.lineWidth = spec.outlineWidth;
    context.strokeStyle = spec.outline;
    context.fillStyle = spec.color;
    for (const { text, x, y } of spec.lines) {
      if (spec.outlineWidth > 0) context.strokeText(text, x, y);
      context.fillText(text, x, y);
    }
  }
}

/** What a mark looks like, in plain values, so the app and the page inside a browser tab draw it alike. */
export type MarkSpec = { readonly id: string; readonly frame: string; readonly color: string } & (
  | {
      readonly path: string;
      readonly width: number;
      readonly opacity: number;
      readonly fill?: boolean;
      readonly frameSize?: readonly [number, number] | undefined;
    }
  | {
      readonly lines: ReadonlyArray<{ readonly text: string } & Point>;
      readonly font: string;
      readonly outline: string;
      readonly outlineWidth: number;
    }
);

const specs = new WeakMap<Mark, MarkSpec>();

export function markSpec(mark: Mark): MarkSpec {
  const known = specs.get(mark);
  if (known) return known;
  const base = { id: `m${mark.id}`, frame: mark.frame, color: mark.color };
  let spec: MarkSpec;
  if (mark.kind === "text") {
    const { lines, baseline } = layoutText(mark);
    spec = {
      ...base,
      lines: lines.map((text, index) => ({
        text,
        x: mark.at.x,
        y: mark.at.y + baseline + index * mark.size * TEXT_LINE_HEIGHT,
      })),
      font: textFont(mark.size),
      outline: textOutline(mark.color),
      outlineWidth: textOutlineWidth(mark.size),
    };
  } else {
    spec = {
      ...base,
      path: markPath(mark),
      width: mark.width,
      opacity: mark.kind === "highlight" ? HIGHLIGHT_OPACITY : 1,
      ...(mark.kind === "cover" ? { fill: true, width: 0, frameSize: mark.frameSize } : {}),
    };
  }
  if (mark.kind !== "text" || handFontLoaded) specs.set(mark, spec);
  return spec;
}

/** A place in the content that a comment is about. */
export interface Region {
  readonly frame: string;
  readonly box: Rect;
}

/** One muted gray for every comment, whatever the drawing's color, so many of them stay calm. */
export const COMMENT_COLOR = "#6b7280";
const COMMENT_HALO = "#ffffff";
/** In screen pixels, as the outline of a comment that is being written has it too. */
export const COMMENT_RADIUS = 10;

const PIN_TEXT = 10;
/** Half of a tag's height, and the least of its width. */
const PIN_HALF = 8;
const PIN_GAP = 4;

/** Above the corner like the name of a frame, clear of what is inside, unless the content ends there. */
const pinCenter = (box: Rect, scale: number, half: number): Point => {
  const above = box.y - (PIN_GAP + PIN_HALF) * scale;
  return above >= PIN_HALF * scale
    ? { x: Math.max(box.x, 0) + half, y: above }
    : {
        x: Math.max(box.x, 0) + PIN_GAP * scale + half,
        y: Math.max(box.y, 0) + (PIN_GAP + PIN_HALF) * scale,
      };
};

export interface Pin {
  readonly number: number;
  readonly center: Point;
  /** Half the width, which grows with the digits. */
  readonly half: number;
}

/**
 * The numbers of the comments, side by side where they would cover each other: to the right, then to
 * the left where the content ends, and in a new row once that is full too.
 */
export function layoutPins(
  regions: ReadonlyArray<Region>,
  scale: number,
  rightOf: (frame: string) => number,
): ReadonlyArray<Pin> {
  const pins: Array<Pin & { readonly frame: string }> = [];
  for (const [index, { frame, box }] of regions.entries()) {
    const number = index + 1;
    const size = PIN_TEXT * scale;
    const text = measure(pinFont(size))?.measureText(String(number)).width ?? size;
    const half = Math.max(PIN_HALF * scale, text / 2 + 4 * scale);
    const right = rightOf(frame);
    const above = pinCenter(box, scale, half);
    // A narrow box at the right edge has its number beside the edge, unless it is scrolled past it.
    const corner = box.x < right ? { ...above, x: Math.min(above.x, right - half) } : above;
    let center = corner;
    let side = 1;
    for (let moved = true; moved;) {
      const other = pins.find(
        (pin) =>
          pin.frame === frame &&
          Math.abs(pin.center.y - center.y) < 18 * scale &&
          Math.abs(pin.center.x - center.x) < pin.half + half,
      );
      if (other) {
        const apart = other.half + half + 3 * scale;
        if (side > 0 && other.center.x + apart + half > right) side = -1;
        const x = other.center.x + side * apart;
        if (x - half >= 0) center = { x, y: center.y };
        else {
          center = { x: corner.x, y: center.y + 21 * scale };
          side = 1;
        }
      }
      moved = other !== undefined;
    }
    pins.push({ frame, number, center, half });
  }
  return pins;
}

export const hitsPin = ({ center, half }: Pin, point: Point, scale: number) =>
  Math.abs(point.x - center.x) <= half + 3 * scale &&
  Math.abs(point.y - center.y) <= (PIN_HALF + 3) * scale;

/** How a commented region shows: `faint` ones make room for the one that is `pointed` at. */
const REGION_LOOKS = {
  quiet: { tint: 0.05, halo: 0.08, line: 0.65, width: 1 },
  faint: { tint: 0.02, halo: 0.03, line: 0.25, width: 1 },
  pointed: { tint: 0.12, halo: 0.2, line: 1, width: 1.5 },
} as const;

/**
 * A commented region. In a `picture` it has to stand out on any content, so a light line goes around
 * it. On the screen that is only a trace, enough for gray content: on dark content more of it blends
 * with the line into a thick one.
 */
export function regionSpecs(
  { frame, box }: Region,
  id: string,
  scale: number,
  look: keyof typeof REGION_LOOKS | "picture",
): ReadonlyArray<MarkSpec> {
  const path = roundedPath(box, COMMENT_RADIUS * scale);
  const base = { frame, path, color: COMMENT_COLOR };
  if (look === "picture")
    return [
      { ...base, id: `${id}-halo`, color: COMMENT_HALO, opacity: 1, width: 4 * scale },
      { ...base, id: `${id}-line`, opacity: 1, width: 2 * scale },
    ];
  const { tint, halo, line, width } = REGION_LOOKS[look];
  return [
    { ...base, id: `${id}-tint`, fill: true, opacity: tint, width: 0 },
    {
      ...base,
      id: `${id}-halo`,
      color: COMMENT_HALO,
      opacity: halo,
      width: (width + 1) * scale,
    },
    { ...base, id: `${id}-line`, opacity: line, width: width * scale },
  ];
}

export function pinSpecs(
  frame: string,
  { number, center, half }: Pin,
  scale: number,
): ReadonlyArray<MarkSpec> {
  const id = `pin-${number}`;
  const text = String(number);
  const size = PIN_TEXT * scale;
  const height = 2 * PIN_HALF * scale;
  const tag = roundedPath(
    { x: center.x - half, y: center.y - height / 2, width: 2 * half, height },
    5 * scale,
  );
  return [
    { frame, id: `${id}-tag`, path: tag, fill: true, opacity: 1, color: COMMENT_COLOR, width: 0 },
    {
      frame,
      id: `${id}-number`,
      color: COMMENT_HALO,
      lines: [
        {
          text,
          x: center.x - (measure(pinFont(size))?.measureText(text).width ?? 0) / 2,
          y: center.y + size * 0.36,
        },
      ],
      font: pinFont(size),
      outline: "none",
      outlineWidth: 0,
    },
  ];
}
