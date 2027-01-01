import type { MarkSpec, Point, Rect, Region } from "./marks";

/** Something in the content that marks move with, in viewport coordinates. */
export interface Frame {
  /** Where its content starts. */
  readonly x: number;
  readonly y: number;
  /** The part of the viewport it shows in. */
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  /** How much of it fits on the screen, and how far it is scrolled. */
  readonly width: number;
  readonly height: number;
  readonly scrollX: number;
  readonly scrollY: number;
  /** Its own box, where content can keep to its far edges, so a cover must not outlive a resize. */
  readonly size?: readonly [number, number];
}

export interface PageState {
  readonly version: number;
  readonly width: number;
  readonly height: number;
  readonly frames: Readonly<Record<string, Frame>>;
}

export interface PageSpot {
  readonly frame: string;
  /** What is under the pointer, in viewport coordinates, and how to find it in the content. */
  readonly element: { readonly rect: Rect; readonly label: string } | null;
}

export type Target = { readonly frame: string; readonly box: Rect };

export interface PageCapture<T extends Target> {
  readonly canvas: HTMLCanvasElement;
  /** Where the region ended up in the picture. */
  readonly region: Rect | null;
  readonly note: string;
  /** Which of `marks` can be seen in it whole. */
  readonly shown: ReadonlySet<T>;
  /** What of the targets is still missing, for the next picture: a long one is cut in parts. */
  readonly left: ReadonlyArray<T>;
}

/** Content that scrolls while it is annotated: a web page or a document. Marks belong to its frames. */
export interface AnnotationPage {
  readonly state: () => PageState;
  /** Told when other content takes the place of what was drawn on. */
  onGone: (() => void) | null;
  /** The address now, when the content can rewrite its own. */
  readonly address?: () => string;
  readonly subscribe: (listener: () => void) => () => void;
  /** The frame for what the keyboard places. */
  readonly home: () => string;
  /**
   * Where the app draws the marks so they scroll with the content. `viewBox` is in the marks' units.
   * Absent when the content draws them itself.
   */
  readonly layer?: {
    readonly element: () => HTMLElement | null;
    readonly place: (frame: string) => {
      readonly box: Rect;
      readonly viewBox: string;
    } | null;
  };
  /** Whether a control belongs to the content's own viewer, so the drawing keys work from it too. */
  readonly owns?: (node: Node) => boolean;
  readonly zoom?: (event: WheelEvent) => void;
  show(specs: ReadonlyArray<MarkSpec>): void;
  locate(point: Point): Promise<PageSpot | null>;
  /** Which frames the content does not have any more, when it can change under the marks. */
  lost?(frames: ReadonlyArray<string>): Promise<ReadonlyArray<string>>;
  scroll(point: Point, dx: number, dy: number): void;
  /**
   * Photographs the content with its marks, as many of the targets as one picture can hold. `cover`
   * gets a still while the content moves.
   */
  capture<T extends Target>(
    specs: ReadonlyArray<MarkSpec>,
    targets: ReadonlyArray<T>,
    marks: ReadonlyArray<T>,
    region: Region | null,
    cover: (still: Blob | null) => void,
  ): Promise<PageCapture<T>>;
  dispose(): void;
}

export function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

const VIEW_GAP = 16;

/** Lays pictures out in a grid close to a square, which stays readable when it is scaled down. */
export function pictureGrid(
  sizes: ReadonlyArray<{ readonly width: number; readonly height: number }>,
) {
  const width = Math.round(Math.max(...sizes.map((size) => size.width)));
  const height = Math.round(Math.max(...sizes.map((size) => size.height)));
  let columns = 1;
  while (columns < sizes.length) {
    const ratio = (count: number) => (count * width) / (Math.ceil(sizes.length / count) * height);
    if (Math.abs(Math.log(ratio(columns + 1))) >= Math.abs(Math.log(ratio(columns)))) break;
    columns += 1;
  }
  const rows = Math.ceil(sizes.length / columns);
  const canvas = document.createElement("canvas");
  canvas.width = columns * width + (columns - 1) * VIEW_GAP;
  canvas.height = rows * height + (rows - 1) * VIEW_GAP;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Missing context");
  context.fillStyle = "#808080";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const cells = sizes.map((_, index) => ({
    x: (index % columns) * (width + VIEW_GAP),
    y: Math.floor(index / columns) * (height + VIEW_GAP),
  }));
  return { canvas, context, columns, cells };
}
