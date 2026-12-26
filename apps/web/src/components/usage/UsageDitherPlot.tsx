import { useEffect, useEffectEvent, useRef } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { createDitherPlot, type DitherPlotOptions, type DitherSeries } from "~/lib/ditherPlot";

/** Fills its positioned parent with dithered series. `version` names the data: a new one redraws. */
interface PlotProps {
  readonly series: readonly DitherSeries[];
  readonly version: string;
  /** Read once, when the plot mounts. */
  readonly options?: DitherPlotOptions;
  /** Draws a smooth line along each series' top edge. */
  readonly line?: boolean;
}
export function UsageDitherPlot(props: PlotProps) {
  const dither = useClientSettings((s) => s.usageDither);
  return <Plot key={String(dither)} {...props} options={{ ...props.options, dither }} />;
}
function Plot({ series, version, options, line = true }: PlotProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lineRef = useRef<HTMLCanvasElement>(null);
  const plotRef = useRef<ReturnType<typeof createDitherPlot>>(null);
  const create = useEffectEvent((canvas: HTMLCanvasElement) =>
    createDitherPlot(canvas, lineRef.current, options),
  );
  const update = useEffectEvent((next: string) => plotRef.current?.setSeries(series, next));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the canvas renderer's frames and observers until unmount
  useEffect(() => {
    if (!canvasRef.current) return;
    const plot = create(canvasRef.current);
    plotRef.current = plot;
    return () => plot.destroy();
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the series to the canvas renderer, which animates from what it last drew
  useEffect(() => {
    update(version);
  }, [version]);

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        className="absolute bottom-0 left-0 max-w-none [image-rendering:pixelated]"
      />
      {line ? <canvas ref={lineRef} className="absolute bottom-0 left-0 max-w-none" /> : null}
    </div>
  );
}
