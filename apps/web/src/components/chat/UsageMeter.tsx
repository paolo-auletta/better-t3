import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";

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
          "absolute inset-y-0 left-0 rounded-[inherit] bg-current motion-safe:transition-[width] motion-safe:duration-300 forced-colors:bg-[Highlight]",
          dither &&
            "[mask-image:repeating-conic-gradient(#000_0_25%,#0006_0_50%),linear-gradient(to_right,#0009,#000)] [mask-size:4px_4px,100%_100%] [mask-composite:intersect] forced-colors:[mask-image:none]",
        )}
        style={{ width: `${Math.min(100, Math.max(0, fill))}%`, opacity: cellOpacity }}
      />
    </span>
  );
}
