import { useClientSettings } from "~/hooks/useSettings";
import { cellAlpha, DITHER_CELL } from "~/lib/ditherCells";
import { cn } from "~/lib/utils";

/** How far a bar fades, in cells. A wide one fades longer, so its start never runs flat. */
const REACH = { bar: 144, wide: 320 } as const;
const ROWS = 8;
const TILE = 8;
/** Drawn above its size, so cells stay square on dense displays. */
const SCALE = 4;

const masks = new Map<number, string>();

/**
 * The end of a bar and the sparse tile that runs on behind it. Anchored to the end, a short bar is
 * the solid part of a long one. One image serves every bar at any width.
 */
function ditherMask(cells: number) {
  const known = masks.get(cells);
  if (known !== undefined) return known;
  const paint = (columns: number, distanceAt: (column: number) => number) => {
    const canvas = document.createElement("canvas");
    canvas.width = columns * SCALE;
    canvas.height = ROWS * SCALE;
    const context = canvas.getContext("2d");
    if (!context) return null;
    for (let column = 0; column < columns; column++)
      for (let row = 0; row < ROWS; row++) {
        context.globalAlpha = cellAlpha(distanceAt(column), cells, row, column);
        context.fillRect(column * SCALE, row * SCALE, SCALE, SCALE);
      }
    return `url("${canvas.toDataURL()}")`;
  };
  const end = paint(cells, (column) => cells - 1 - column);
  const rest = paint(TILE, () => cells);
  const height = `${ROWS * DITHER_CELL}px`;
  const reach = `${cells * DITHER_CELL}px`;
  const mask =
    end && rest
      ? `${end} right top / ${reach} ${height} repeat-y, ${rest} right ${reach} top / ${TILE * DITHER_CELL}px ${height}`
      : "";
  masks.set(cells, mask);
  return mask;
}

export function UsageMeter({
  fill,
  track = false,
  wide = false,
}: {
  fill: number;
  track?: boolean;
  wide?: boolean;
}) {
  const dither = useClientSettings((s) => s.usageDither);
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]",
        track && "bg-current/10",
      )}
    >
      <span
        className="absolute inset-y-0 left-0 rounded-[inherit] bg-current motion-safe:transition-[width] motion-safe:duration-300 forced-colors:bg-[Highlight]! forced-colors:[mask-image:none]!"
        style={{
          width: `${Math.min(100, Math.max(0, fill))}%`,
          ...(dither ? { mask: ditherMask(REACH[wide ? "wide" : "bar"]) } : { opacity: 0.88 }),
        }}
      />
    </span>
  );
}
