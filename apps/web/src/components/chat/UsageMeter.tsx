import { useEffect, useRef, type CSSProperties } from "react";

import { createDitherMeter, DITHER_SHADES } from "~/lib/ditherMeter";

export function UsageMeter({
  fill,
  track = false,
  cellOpacity,
}: {
  fill: number;
  /** Lays a faint checker over the part the solid fill has not reached, following it as it moves. */
  track?: boolean;
  cellOpacity?: number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const meterRef = useRef<ReturnType<typeof createDitherMeter>>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the SVG renderer's frames and observers until unmount
  useEffect(() => {
    if (!svgRef.current) return;
    // Starts empty; the effect below supplies the level.
    // Clipped rather than moved, so the checker stays put while the edge slides over it.
    const meter = createDitherMeter(svgRef.current, 0, (width) => {
      trackRef.current?.style.setProperty("clip-path", `inset(0 0 0 ${width}px)`);
    });
    meterRef.current = meter;
    return () => meter.destroy();
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the level to the SVG renderer, which animates from what it last drew
  useEffect(() => {
    meterRef.current?.setFill(fill);
  }, [fill]);

  return (
    <>
      {track ? <span ref={trackRef} aria-hidden className="usage-pool-rest" /> : null}
      <svg
        ref={svgRef}
        className="usage-cells"
        style={{ "--usage-fill": `${fill}%`, opacity: cellOpacity } as CSSProperties}
        shapeRendering="crispEdges"
        fill="currentColor"
      >
        {DITHER_SHADES.map((opacity) => (
          <path key={opacity} opacity={opacity} />
        ))}
      </svg>
    </>
  );
}
