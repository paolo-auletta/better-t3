import { observeResize } from "./observeResize";

// The dither mostly trails past the level, so the solid part reads as the percentage.
const TIP_BEFORE = 2;
const TIP_AFTER = 9;
// A dissolving cell steps through these before it disappears, one path each.
export const DITHER_SHADES = [1, 0.68, 0.36] as const;
export const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

interface Edges {
  /** Every column before this one is filled. */
  readonly solid: number;
  /** Every column from this one on is empty; the dither spans the two. */
  readonly outer: number;
}

const EMPTY: Edges = { solid: 0, outer: 0 };

function restingEdges(fill: number, columns: number): Edges {
  if (fill <= 0 || columns === 0) return EMPTY;
  const level = Math.max(1, (Math.min(fill, 100) / 100) * columns);
  return {
    // Near the end there is no room to trail, so the solid part closes up to a full bar.
    solid: level - Math.min(TIP_BEFORE, level * 0.3, columns - level),
    // A short bar gets a shorter trail, or a quarter left would look like nearly half.
    outer: level + Math.min(TIP_AFTER, level * 0.8, columns * 0.12),
  };
}

function noise(column: number, row: number, seed: number) {
  let hash = Math.imul(column + 1, 374761393) ^ Math.imul(row + 1, 668265263);
  hash = Math.imul(hash ^ Math.imul(seed + 1, 1274126177), 1103515245);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822519);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

const easeOut = (progress: number, power: number) => 1 - (1 - Math.min(1, progress)) ** power;
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

/** Draws a usage level as square cells and moves between levels by dithering its edge. */
export function createDitherMeter(
  svg: SVGSVGElement,
  initialFill: number,
  /** Told the width of the solid part, in pixels, whenever it is redrawn. */
  onSolid?: (width: number) => void,
) {
  const view = svg.ownerDocument.defaultView;
  const paths = [...svg.querySelectorAll("path")];
  const reducedMotion = view?.matchMedia("(prefers-reduced-motion: reduce)");
  const seed = Math.floor(Math.random() * 1000);
  let fill = initialFill;
  let cell = 2;
  let rows = 0;
  let columns = 0;
  let visible = false;
  let frame = 0;
  let last: number | null = null;
  let elapsed = 0;
  let duration = 0;
  let shuffles = 0;
  let from = EMPTY;
  let to = EMPTY;
  let current = EMPTY;

  const draw = (progress: number) => {
    const falling = to.outer < from.outer;
    // The leading edge outruns the other one, so the dither is widest mid-flight. A falling
    // level clears its solid part first and leaves the pieces behind it to crumble.
    const solid = falling ? easeOut(progress / 0.3, 3) : easeOut(progress, 2);
    const outer = falling ? easeOut(progress, 1.6) : easeOut(progress, 5);
    current = {
      solid: mix(from.solid, to.solid, solid),
      outer: mix(from.outer, to.outer, outer),
    };
    const remaining = shuffles * (1 - progress) ** 2.4;
    const shades = DITHER_SHADES.map(() => "");
    // Only the dithered band needs per-cell sampling, even on a full-width pool.
    const first = Math.min(columns, Math.floor(current.solid));
    const end = Math.min(columns, Math.ceil(current.outer));
    for (let row = 0; row < rows; row++) {
      let start = 0;
      let shade = first > 0 ? 0 : -1;
      for (let column = first; column <= end; column++) {
        let next = -1;
        if (column < end) {
          const level =
            (current.outer - column - 0.5) / Math.max(0.01, current.outer - current.solid);
          if (level >= 1) next = 0;
          else if (level > 0) {
            // Each cell reshuffles on its own beat, ever slower, then locks to the fixed pattern.
            const beat = Math.floor(remaining + noise(column, row, seed) * 0.98);
            const fine =
              beat === 0
                ? ((BAYER[row % BAYER.length]?.[column % 4] ?? 0) + 0.5) / 16
                : noise(column, row, seed + beat);
            const clump = noise(Math.floor(column / 3), 9, seed);
            const threshold = falling ? mix(fine, clump, 0.45 * (1 - progress)) : fine;
            const margin = level - threshold;
            next = margin <= 0 ? -1 : margin < 0.1 ? 2 : margin < 0.24 ? 1 : 0;
          }
        }
        if (next === shade) continue;
        if (shade >= 0) {
          const width = (column - start) * cell;
          shades[shade] += `M${start * cell} ${row * cell}h${width}v${cell}h${-width}z`;
        }
        shade = next;
        start = column;
      }
    }
    paths.forEach((path, index) => path.setAttribute("d", shades[index] ?? ""));
    onSolid?.(first * cell);
  };

  const stop = () => {
    if (frame) view?.cancelAnimationFrame(frame);
    frame = 0;
    last = null;
  };

  const step = (now: number) => {
    // Capped, so motion waits for a hidden window instead of finishing unseen.
    elapsed += last === null ? 0 : Math.min(now - last, 50);
    last = now;
    const progress = Math.min(1, elapsed / duration);
    draw(progress);
    if (progress < 1) frame = view?.requestAnimationFrame(step) ?? 0;
    else stop();
  };

  const move = () => {
    stop();
    from = current;
    to = restingEdges(fill, columns);
    if (!view || reducedMotion?.matches || columns === 0) {
      from = to;
      draw(1);
      return;
    }
    const distance = Math.min(1, Math.abs(to.outer - from.outer) / (columns * 0.2));
    if (distance === 0) return;
    elapsed = 0;
    duration = mix(700, 2200, distance);
    shuffles = mix(3, 11, distance);
    frame = view.requestAnimationFrame(step);
  };

  const unobserveSize = observeResize(svg, ([entry]) => {
    if (!entry) return;
    const { width, height } = entry.contentRect;
    const nextCell = height >= 16 && width >= 128 ? 4 : 2;
    const nextRows = Math.ceil(height / nextCell);
    const next = Math.ceil(width / nextCell);
    if (next === columns && nextRows === rows && nextCell === cell) return;
    cell = nextCell;
    rows = nextRows;
    const scale = columns === 0 ? 0 : next / columns;
    columns = next;
    if (!visible) return;
    if (frame) {
      from = { solid: from.solid * scale, outer: from.outer * scale };
      to = restingEdges(fill, columns);
    } else if (scale === 0) {
      move();
    } else {
      from = to = restingEdges(fill, columns);
      draw(1);
    }
  });

  const observer =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries, source) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          source.disconnect();
          visible = true;
          move();
        });
  observer?.observe(svg);

  return {
    setFill(next: number) {
      if (next === fill) return;
      fill = next;
      if (visible) move();
    },
    destroy() {
      stop();
      unobserveSize();
      observer?.disconnect();
    },
  };
}
