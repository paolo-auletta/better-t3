import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";

/** How a fill breaks into cells at its end: rows of 2px cells, one per bit. Gauges bend the same tile. */
export const METER_TIP = [
  "11111111111101101000",
  "11111101110110100100",
  "11111111101101010010",
  "11110111011010101000",
  "11111111110111000101",
  "11111101101100101000",
  "11111111111011010010",
  "11101110110100100100",
];
// One repeating tile keeps the texture fixed in CSS pixels, even on very wide limit bars.
const tip = METER_TIP.map((row, y) =>
  [...row].map((bit, x) => (bit === "1" ? `M${x * 2} ${y * 2}h2v2h-2Z` : "")).join(""),
).join("");
const tipMask = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 16" preserveAspectRatio="none" width="40" height="16"><path d="${tip}"/></svg>`)}")`;

export function UsageMeter({
  fill,
  track = false,
  cellOpacity,
}: {
  fill: number;
  track?: boolean;
  cellOpacity?: number;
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
        className={cn(
          "absolute inset-y-0 left-0 rounded-[inherit] bg-current motion-safe:transition-[width] motion-safe:duration-300 forced-colors:bg-[Highlight]!",
          dither && "forced-colors:[mask-image:none]!",
        )}
        style={{
          width: `${Math.min(100, Math.max(0, fill))}%`,
          opacity: cellOpacity,
          ...(dither && {
            background:
              "linear-gradient(to right, color-mix(in srgb, currentColor 50%, transparent), currentColor 90%)",
            mask: `linear-gradient(black,black) left / calc(100% - min(40px, 42%) + 0.5px) 100% no-repeat, ${tipMask} right / min(40px, 42%) 16px repeat-y`,
          }),
        }}
      />
    </span>
  );
}
