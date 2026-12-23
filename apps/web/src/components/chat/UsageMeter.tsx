import { useEffect, useRef, type CSSProperties } from "react";

import { createDitherMeter, DITHER_SHADES } from "~/lib/ditherMeter";

export function UsageMeter({ fill }: { fill: number }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const meterRef = useRef<ReturnType<typeof createDitherMeter>>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the SVG renderer's frames and observers until unmount
  useEffect(() => {
    if (!svgRef.current) return;
    // Starts empty; the effect below supplies the level.
    const meter = createDitherMeter(svgRef.current, 0);
    meterRef.current = meter;
    return () => meter.destroy();
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the level to the SVG renderer, which animates from what it last drew
  useEffect(() => {
    meterRef.current?.setFill(fill);
  }, [fill]);

  return (
    <svg
      ref={svgRef}
      className="usage-cells"
      style={{ "--usage-fill": `${fill}%` } as CSSProperties}
      shapeRendering="crispEdges"
      fill="currentColor"
    >
      {DITHER_SHADES.map((opacity) => (
        <path key={opacity} opacity={opacity} />
      ))}
    </svg>
  );
}
