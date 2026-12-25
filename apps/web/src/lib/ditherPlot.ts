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
  /** Side of one square cell, in CSS pixels. */
  readonly cell?: number;
  /** Draws the top edge as a solid, connected line of cells. */
  readonly outline?: boolean;
  /** How much of the fill is lit right under the edge, and at its base. */
  readonly density?: readonly [edge: number, base: number];
  readonly fillOpacity?: number;
}

interface Shape {
  readonly color: string;
  readonly strength: number;
  readonly top: Float32Array;
  readonly base: Float32Array;
}

const DURATION = 520;
const easeOut = (progress: number) => 1 - (1 - progress) ** 3;
const EMPTY = new Float32Array(0);

/** Draws areas and bars as square cells, one canvas pixel per cell, and moves between shapes. */
export function createDitherPlot(canvas: HTMLCanvasElement, options: DitherPlotOptions = {}) {
  const { cell = 4, outline = true, density = [0.7, 0.06], fillOpacity = 0.62 } = options;
  const view = canvas.ownerDocument.defaultView;
  const context = canvas.getContext("2d", { willReadFrequently: true });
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

  const draw = () => {
    if (!context || columns === 0 || rows === 0) return;
    const shapes = [...current.values()];
    const palette = shapes.map((shape) => resolveColor(shape.color));
    const image = context.createImageData(columns, rows);
    const { data } = image;
    shapes.forEach((shape, index) => {
      const [red, green, blue] = palette[index]!;
      const at = (column: number) => {
        const level = shape.top[Math.max(0, Math.min(columns - 1, column))] ?? 0;
        // A small amount still gets a cell; only nothing at all leaves the column empty.
        return level > 0.0005 ? Math.max(1, Math.round(level * rows)) : 0;
      };
      for (let column = 0; column < columns; column++) {
        const top = at(column);
        const base = Math.round((shape.base[column] ?? 0) * rows);
        if (top <= base) continue;
        // Reaching down to the lower neighbor keeps a steep edge connected.
        const edge = outline ? Math.min(top - 1, at(column - 1), at(column + 1)) : top;
        for (let level = base; level < top; level++) {
          const solid = level >= edge;
          if (!solid) {
            const height = (level - base + 0.5) / (top - base);
            const lit = density[1] + (density[0] - density[1]) * height ** 1.6;
            // Each series starts elsewhere in the pattern, so one shows through another's gaps.
            const row = level + index * 2;
            const threshold = ((BAYER[row % 4]?.[(column + index) % 4] ?? 0) + 0.5) / 16;
            if (lit <= threshold) continue;
          }
          const pixel = ((rows - 1 - level) * columns + column) * 4;
          data[pixel] = red;
          data[pixel + 1] = green;
          data[pixel + 2] = blue;
          data[pixel + 3] = 255 * shape.strength * (solid ? 1 : fillOpacity);
        }
      }
    });
    context.putImageData(image, 0, 0);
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
    if (elapsed >= DURATION) return settle();
    blend(easeOut(elapsed / DURATION));
    draw();
    frame = view?.requestAnimationFrame(step) ?? 0;
  };

  const unobserveSize = observeResize(canvas.parentElement ?? canvas, ([entry]) => {
    if (!entry) return;
    const nextColumns = Math.ceil(entry.contentRect.width / cell);
    const nextRows = Math.floor(entry.contentRect.height / cell);
    if (nextColumns === columns && nextRows === rows) return;
    const first = columns === 0;
    columns = nextColumns;
    rows = nextRows;
    canvas.width = columns;
    canvas.height = rows;
    canvas.style.width = `${columns * cell}px`;
    canvas.style.height = `${rows * cell}px`;
    to = sample();
    if (first && series.length > 0) start();
    else settle();
  });

  function start() {
    stop();
    from = current;
    to = sample();
    if (!view || reducedMotion?.matches || columns === 0) return settle();
    elapsed = 0;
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
