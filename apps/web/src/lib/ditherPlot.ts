import { subscribeRenderedAppearance } from "../hooks/useTheme";
import { subscribeThemeCss } from "../themeCss";
import { BAYER } from "./ditherMeter";
import { observeResize } from "./observeResize";

/** One filled shape. Positions and levels are fractions of the plot, measured from its bottom left. */
export interface DitherSeries {
  readonly key: string;
  /** Any CSS color, theme tokens included. */
  readonly color: string;
  /** Where the fill ends and starts at a position; equal levels leave the column empty. */
  readonly top: (x: number) => number;
  readonly base?: (x: number) => number;
  /** 0 to 1. Dims a series without redrawing its shape. */
  readonly strength?: number;
}

export interface DitherPlotOptions {
  /**
   * Where the fill is densest: under its top edge, fading down, or at its base, thinning upward.
   * Edge suits areas that overlap or stack, base suits bars.
   */
  readonly dense?: "edge" | "base";
  /** Caps each filled column with a solid cell, for bars drawn without a line. */
  readonly cap?: boolean;
}

/** Side of one square cell in CSS pixels: fine enough to read as a tone, not as a checkerboard. */
const CELL = 2;
/**
 * Cells the pattern leaves unlit keep this much of the lit ones' opacity. Holes would show the
 * page through the fill, which reads as noise. Two tiers over a 4x4 Bayer matrix, one color at
 * varying opacity, is how Dither Kit draws its fills (MIT, Boring-Software-Inc/dither-kit).
 */
const UNLIT = 0.35;
export const LINE_WIDTH = 1.5;
/** What is left of a fill another one covers. Mixed at full strength, the two make a third color. */
const COVERED = 0.12;

/** Density under an edge, by the distance from it as a fraction of the fill's full reach. */
const edgeDensity = (distance: number) => 0.05 + 0.9 * (1 - distance) ** 1.5;

/** One cell's opacity: the denser the fill, the more cells of the pattern are fully lit. */
function cellAlpha(density: number, column: number, row: number) {
  const threshold = ((BAYER[row % 4]?.[column % 4] ?? 0) + 0.5) / 16;
  return (0.22 + 0.6 * density) * (density > threshold ? 1 : UNLIT);
}

interface Shape {
  readonly color: string;
  readonly strength: number;
  readonly top: Float32Array;
  readonly base: Float32Array;
}

const DURATION = 520;
/** A change of strength alone answers a pointer, so it is quicker. */
const DIM_DURATION = 160;
const easeOut = (progress: number) => 1 - (1 - progress) ** 3;
const EMPTY = new Float32Array(0);

/**
 * Fills shapes with dithered cells, one canvas pixel per cell, and moves between shapes. A smooth
 * line along each top edge goes on `lineCanvas`, when given, so both move as one.
 */
export function createDitherPlot(
  canvas: HTMLCanvasElement,
  lineCanvas: HTMLCanvasElement | null,
  { dense = "edge", cap = false }: DitherPlotOptions = {},
) {
  const view = canvas.ownerDocument.defaultView;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const lineContext = lineCanvas?.getContext("2d") ?? null;
  const reducedMotion = view?.matchMedia("(prefers-reduced-motion: reduce)");
  const colors = new Map<string, readonly [number, number, number]>();
  let series: readonly DitherSeries[] = [];
  let version: string | null = null;
  let columns = 0;
  let rows = 0;
  let from = new Map<string, Shape>();
  let to = new Map<string, Shape>();
  let current = new Map<string, Shape>();
  let frame = 0;
  let last: number | null = null;
  let elapsed = 0;
  let duration = DURATION;

  // The canvas itself resolves tokens and color-mix(); one painted pixel turns any color into RGB.
  const resolveColor = (color: string) => {
    const known = colors.get(color);
    if (known) return known;
    if (!context || !view) return [0, 0, 0] as const;
    canvas.style.color = color;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = view.getComputedStyle(canvas).color;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
    const resolved = [red, green, blue] as const;
    colors.set(color, resolved);
    return resolved;
  };

  const drawFill = (shapes: readonly Shape[]) => {
    if (!context) return;
    const palette = shapes.map((shape) => resolveColor(shape.color));
    const image = context.createImageData(columns, rows);
    const { data } = image;
    shapes.forEach((shape, index) => {
      const [red, green, blue] = palette[index]!;
      for (let column = 0; column < columns; column++) {
        const level = shape.top[column] ?? 0;
        const base = Math.round((shape.base[column] ?? 0) * rows);
        // A small amount still gets a cell; only nothing at all leaves the column empty.
        const top = Math.max(
          Math.round(level * rows),
          level > (shape.base[column] ?? 0) ? base + 1 : base,
        );
        // Short shapes fade over the same distance as tall ones, so low values stay solid.
        const reach = Math.max(rows / 2, top - base);
        for (let row = base; row < top; row++) {
          const density =
            dense === "edge"
              ? edgeDensity((top - row - 1) / reach)
              : 1 - (0.65 * (row - base + 0.5)) / (top - base);
          const alpha = cap && row === top - 1 ? 0.9 : cellAlpha(density, column, row);
          const pixel = ((rows - 1 - row) * columns + column) * 4;
          // Cut by the front fill's strength, so a dimmed one hides nothing. The lines stay whole.
          const source = alpha * shape.strength;
          const kept = 1 - (1 - COVERED) * shape.strength;
          const under = ((data[pixel + 3] ?? 0) / 255) * (1 - source) * kept;
          const total = source + under;
          if (total === 0) continue;
          data[pixel] = (red * source + (data[pixel] ?? 0) * under) / total;
          data[pixel + 1] = (green * source + (data[pixel + 1] ?? 0) * under) / total;
          data[pixel + 2] = (blue * source + (data[pixel + 2] ?? 0) * under) / total;
          data[pixel + 3] = total * 255;
        }
      }
    });
    context.putImageData(image, 0, 0);
  };

  const drawLines = (shapes: readonly Shape[]) => {
    if (!lineCanvas || !lineContext) return;
    const width = columns * CELL;
    const height = rows * CELL;
    // Read each time: moving to another display changes the ratio without a resize.
    const ratio = view?.devicePixelRatio ?? 1;
    if (lineCanvas.width !== Math.floor(width * ratio)) {
      lineCanvas.width = width * ratio;
      lineCanvas.height = height * ratio;
      lineCanvas.style.width = `${width}px`;
      lineCanvas.style.height = `${height}px`;
    }
    lineContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    lineContext.clearRect(0, 0, width, height);
    lineContext.lineWidth = LINE_WIDTH;
    lineContext.lineJoin = "round";
    for (const shape of shapes) {
      lineContext.strokeStyle = `rgb(${resolveColor(shape.color).join(" ")})`;
      lineContext.globalAlpha = shape.strength;
      lineContext.beginPath();
      let connected = false;
      shape.top.forEach((level, column) => {
        // Nothing used, nothing drawn: the baseline belongs to the axis.
        if ((level - (shape.base[column] ?? 0)) * height < LINE_WIDTH) {
          connected = false;
          return;
        }
        // Kept a hair inside, or a line at zero or at the top would be cut in half.
        const y = Math.min(height - 1, Math.max(1, (1 - level) * height));
        const x = (column + 0.5) * CELL;
        if (connected) lineContext.lineTo(x, y);
        else lineContext.moveTo(x, y);
        connected = true;
      });
      lineContext.stroke();
    }
  };

  const draw = () => {
    if (columns === 0 || rows === 0) return;
    const shapes = [...current.values()];
    drawFill(shapes);
    drawLines(shapes);
  };

  const sample = () => {
    const next = new Map<string, Shape>();
    for (const { key, color, top, base, strength = 1 } of series) {
      const read = (level: ((x: number) => number) | undefined) =>
        level
          ? Float32Array.from({ length: columns }, (_, column) => level((column + 0.5) / columns))
          : new Float32Array(columns);
      next.set(key, { color, strength, top: read(top), base: read(base) });
    }
    return next;
  };

  const stop = () => {
    if (frame) view?.cancelAnimationFrame(frame);
    frame = 0;
    last = null;
  };

  const settle = () => {
    stop();
    current = from = to;
    draw();
  };

  const blend = (progress: number) => {
    const mix = (start: Float32Array, end: Float32Array) =>
      end.map((value, column) => {
        const origin = start[column] ?? 0;
        return origin + (value - origin) * progress;
      });
    current = new Map(
      Array.from(to, ([key, shape]) => {
        const origin = from.get(key);
        const strength = origin?.strength ?? shape.strength;
        return [
          key,
          {
            color: shape.color,
            strength: strength + (shape.strength - strength) * progress,
            top: mix(origin?.top ?? EMPTY, shape.top),
            base: mix(origin?.base ?? EMPTY, shape.base),
          },
        ];
      }),
    );
  };

  const step = (now: number) => {
    // Capped, so motion waits for a hidden window instead of finishing unseen.
    elapsed += last === null ? 0 : Math.min(now - last, 50);
    last = now;
    if (elapsed >= duration) return settle();
    blend(easeOut(elapsed / duration));
    draw();
    frame = view?.requestAnimationFrame(step) ?? 0;
  };

  const unobserveSize = observeResize(canvas.parentElement ?? canvas, ([entry]) => {
    if (!entry) return;
    const nextColumns = Math.ceil(entry.contentRect.width / CELL);
    const nextRows = Math.floor(entry.contentRect.height / CELL);
    if (nextColumns === columns && nextRows === rows) return;
    const first = columns === 0;
    columns = nextColumns;
    rows = nextRows;
    canvas.width = columns;
    canvas.height = rows;
    canvas.style.width = `${columns * CELL}px`;
    canvas.style.height = `${rows * CELL}px`;
    // Emptied, so the next draw sizes it even when only the height changed.
    if (lineCanvas) lineCanvas.width = 0;
    to = sample();
    if (first && series.length > 0) start();
    else settle();
  });

  const keepsShape = () =>
    from.size === to.size &&
    Array.from(to).every(([key, { top, base }]) => {
      const origin = from.get(key);
      return (
        origin !== undefined &&
        top.every((level, column) => level === origin.top[column]) &&
        base.every((level, column) => level === origin.base[column])
      );
    });

  function start() {
    stop();
    from = current;
    to = sample();
    if (!view || reducedMotion?.matches || columns === 0) return settle();
    elapsed = 0;
    duration = keepsShape() ? DIM_DURATION : DURATION;
    frame = view.requestAnimationFrame(step);
  }

  const recolor = () => {
    colors.clear();
    draw();
  };
  const unsubscribeAppearance = subscribeRenderedAppearance(recolor);
  const unsubscribeThemeCss = subscribeThemeCss(recolor);

  return {
    /** The version names the data: the same one again draws nothing. */
    setSeries(next: readonly DitherSeries[], nextVersion: string) {
      if (nextVersion === version) return;
      version = nextVersion;
      series = next;
      if (columns > 0) start();
    },
    destroy() {
      stop();
      unobserveSize();
      unsubscribeAppearance();
      unsubscribeThemeCss();
    },
  };
}

/** Cells in the bar mask, so also the longest a bar may be. */
const BAR_REACH = 150;
const BAR_ROWS = 5;
/** Canvas pixels per cell, so the mask stays sharp up to a device pixel ratio of 2. */
const BAR_SCALE = 4;
export const BAR_MAX_WIDTH = BAR_REACH * CELL;
let barMask: string | undefined;

/**
 * The plot's fill turned on its side, as a CSS mask: dense at the right end, dissolving to the left.
 * One image serves every bar, so a table of them needs no canvas and takes its colors from CSS.
 */
export function ditherBarMask() {
  if (barMask !== undefined) return barMask;
  const canvas = document.createElement("canvas");
  canvas.width = BAR_REACH * BAR_SCALE;
  canvas.height = BAR_ROWS * BAR_SCALE;
  const context = canvas.getContext("2d");
  if (!context) return (barMask = "none");
  for (let distance = 0; distance < BAR_REACH; distance++) {
    for (let row = 0; row < BAR_ROWS; row++) {
      context.globalAlpha = cellAlpha(
        Math.max(0.4, edgeDensity(distance / BAR_REACH)),
        distance,
        row,
      );
      const x = (BAR_REACH - 1 - distance) * BAR_SCALE;
      context.fillRect(x, row * BAR_SCALE, BAR_SCALE, BAR_SCALE);
    }
  }
  // The second layer fades a bar over its own length, so a short one dissolves as well.
  const cells = `url(${canvas.toDataURL()}) right center / ${BAR_MAX_WIDTH}px ${BAR_ROWS * CELL}px no-repeat`;
  return (barMask = `${cells} intersect, linear-gradient(to right, rgb(0 0 0 / 65%), #000 70%)`);
}
