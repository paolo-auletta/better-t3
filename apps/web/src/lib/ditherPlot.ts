import { subscribeRenderedAppearance } from "../hooks/useTheme";
import { subscribeThemeCss } from "../themeCss";

import { observeResize } from "./observeResize";

/** One filled shape. Positions and levels are fractions of the plot, measured from its bottom left. */
export interface DitherSeries {
  readonly key: string;
  /** Any CSS color, theme tokens included. */
  readonly color: string;
  /**
   * Where the fill ends and starts at a position; equal levels leave the column empty. `columns` is
   * how many the plot has, for shapes that must land on whole cells.
   */
  readonly top: (x: number, columns: number) => number;
  readonly base?: (x: number, columns: number) => number;
  /** 0 to 1. Fills evenly, denser for more, instead of like a meter. */
  readonly level?: (x: number, columns: number) => number;
  /** Dissolves only where nothing stands on it, so a tall stack of small parts stays calm. */
  readonly openTipOnly?: boolean;
  /** 0 to 1. Dims a series without redrawing its shape. */
  readonly strength?: number;
}

export interface DitherPlotOptions {
  readonly dither?: boolean;
}

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

const CELL = 2;
/** The most cells a fill takes to dissolve at its top, and the most of its height. */
const TIP_CELLS = 9;
const TIP_SHARE = 0.42;
const SOLID = 0.88;
const UNLIT = 0.1;

const threshold = (column: number, row: number) => ((BAYER[row % 4]?.[column % 4] ?? 0) + 0.5) / 16;

/** The meter's look, standing up: a body that brightens toward its end, then breaks into cells. */
function meterAlpha(
  fromBase: number,
  height: number,
  column: number,
  row: number,
  dissolves: boolean,
) {
  const tip = !dissolves ? 0 : Math.min(TIP_CELLS, Math.floor(height * TIP_SHARE));
  const fromTop = height - 1 - fromBase;
  if (fromTop < tip && threshold(column, row) > (fromTop + 0.7) / tip) return 0;
  return 0.46 + 0.46 * ((fromBase + 1) / height);
}

interface Shape {
  readonly color: string;
  readonly strength: number;
  readonly top: Float32Array;
  readonly base: Float32Array;
  readonly level: Float32Array | null;
  readonly openTipOnly: boolean;
}

const DURATION = 520;
/** A change of strength alone answers a pointer, so it is quicker. */
const DIM_DURATION = 160;
const easeOut = (progress: number) => 1 - (1 - progress) ** 3;
const EMPTY = new Float32Array(0);

/**
 * Fills shapes and moves between them: with dithered cells, one canvas pixel each, or solid at the
 * display's own resolution.
 */
export function createDitherPlot(
  canvas: HTMLCanvasElement,
  { dither = true }: DitherPlotOptions = {},
) {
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
  let duration = DURATION;

  // The canvas itself resolves tokens and color-mix(); one painted pixel turns any color into RGB.
  const resolveColor = (color: string) => {
    const known = colors.get(color);
    if (known) return known;
    if (!context || !view) return [0, 0, 0] as const;
    canvas.style.color = color;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = view.getComputedStyle(canvas).color;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
    context.clearRect(0, 0, 1, 1);
    const resolved = [red, green, blue] as const;
    colors.set(color, resolved);
    return resolved;
  };

  /** The shape's bottom row, one cell above whatever it stands on. */
  const baseRow = (shape: Shape, column: number) => {
    const base = Math.round((shape.base[column] ?? 0) * rows);
    return base > 0 ? base + 1 : 0;
  };
  const topRow = (shape: Shape, column: number) => {
    const level = shape.top[column] ?? 0;
    const base = baseRow(shape, column);
    // A small amount still gets a cell; only nothing at all leaves the column empty.
    return level > (shape.base[column] ?? 0) ? Math.max(Math.round(level * rows), base + 1) : base;
  };

  const drawCells = (shapes: readonly Shape[]) => {
    if (!context) return;
    const palette = shapes.map((shape) => resolveColor(shape.color));
    const image = context.createImageData(columns, rows);
    const { data } = image;
    const highest = Float32Array.from({ length: columns }, (_, column) =>
      Math.max(0, ...shapes.map((shape) => shape.top[column] ?? 0)),
    );
    shapes.forEach((shape, index) => {
      const [red, green, blue] = palette[index]!;
      for (let column = 0; column < columns; column++) {
        const base = baseRow(shape, column);
        const top = Math.min(rows, topRow(shape, column));
        const level = shape.level?.[column];
        // At the plot's own edge there is nothing to dissolve into.
        const dissolves =
          top < rows && (!shape.openTipOnly || (shape.top[column] ?? 0) >= highest[column]! - 1e-6);
        for (let row = base; row < top; row++) {
          const alpha =
            level === undefined
              ? meterAlpha(row - base, top - base, column, row, dissolves)
              : threshold(column, row) < level
                ? SOLID
                : UNLIT;
          if (alpha === 0) continue;
          const pixel = ((rows - 1 - row) * columns + column) * 4;
          data[pixel] = red;
          data[pixel + 1] = green;
          data[pixel + 2] = blue;
          data[pixel + 3] = alpha * shape.strength * 255;
        }
      }
    });
    context.putImageData(image, 0, 0);
  };

  const drawSolid = (shapes: readonly Shape[]) => {
    if (!context) return;
    const width = columns * CELL;
    const height = rows * CELL;
    // Read each time: moving to another display changes the ratio without a resize.
    const ratio = view?.devicePixelRatio ?? 1;
    if (
      canvas.width !== Math.floor(width * ratio) ||
      canvas.height !== Math.floor(height * ratio)
    ) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
    }
    const palette = shapes.map((shape) => resolveColor(shape.color));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const baseY = (shape: Shape, column: number) => {
      const base = shape.base[column] ?? 0;
      return height * (1 - base) - (base > 0 ? CELL : 0);
    };
    const topY = (shape: Shape, column: number) =>
      Math.min(height * (1 - (shape.top[column] ?? 0)), baseY(shape, column) - 1);
    shapes.forEach((shape, index) => {
      context.fillStyle = `rgb(${palette[index]!.join(" ")})`;
      const filled = (column: number) =>
        column < columns && (shape.top[column] ?? 0) > (shape.base[column] ?? 0);
      for (let start = 0; start < columns; start++) {
        if (!filled(start)) continue;
        const level = shape.level?.[start];
        let end = start;
        while (filled(end + 1) && shape.level?.[end + 1] === level) end++;
        context.globalAlpha =
          shape.strength * (level === undefined ? SOLID : UNLIT + (SOLID - UNLIT) * level);
        context.beginPath();
        context.moveTo(start * CELL, baseY(shape, start));
        context.lineTo(start * CELL, topY(shape, start));
        for (let column = start; column <= end; column++)
          context.lineTo((column + 0.5) * CELL, topY(shape, column));
        context.lineTo((end + 1) * CELL, topY(shape, end));
        context.lineTo((end + 1) * CELL, baseY(shape, end));
        for (let column = end; column >= start; column--)
          context.lineTo((column + 0.5) * CELL, baseY(shape, column));
        context.closePath();
        context.fill();
        start = end;
      }
    });
  };

  const draw = () => {
    if (columns === 0 || rows === 0) return;
    (dither ? drawCells : drawSolid)([...current.values()]);
  };

  const sample = () => {
    const next = new Map<string, Shape>();
    for (const { key, color, top, base, level, openTipOnly = false, strength = 1 } of series) {
      const read = (at: (x: number, columns: number) => number) =>
        Float32Array.from({ length: columns }, (_, column) =>
          at((column + 0.5) / columns, columns),
        );
      next.set(key, {
        color,
        strength,
        top: read(top),
        base: base ? read(base) : new Float32Array(columns),
        level: level ? read(level) : null,
        openTipOnly,
      });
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
            openTipOnly: shape.openTipOnly,
            strength: strength + (shape.strength - strength) * progress,
            top: mix(origin?.top ?? EMPTY, shape.top),
            base: mix(origin?.base ?? EMPTY, shape.base),
            level: shape.level && mix(origin?.level ?? EMPTY, shape.level),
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
    if (dither) {
      canvas.width = columns;
      canvas.height = rows;
    }
    canvas.style.width = `${columns * CELL}px`;
    canvas.style.height = `${rows * CELL}px`;
    to = sample();
    if (first && series.length > 0) start();
    else settle();
  });

  const keepsShape = () =>
    from.size === to.size &&
    Array.from(to).every(([key, { top, base, level }]) => {
      const origin = from.get(key);
      return (
        origin !== undefined &&
        top.every((level, column) => level === origin.top[column]) &&
        base.every((value, column) => value === origin.base[column]) &&
        (level === null || level.every((value, column) => value === origin.level?.[column]))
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
