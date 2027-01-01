import { useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { hexToHsv, hsvToHex, type HsvColor } from "../../lib/color";
import { ColorHueSlider, ColorSaturationValuePlane } from "./color-picker";
import { Input } from "./input";

/** Any color, for the end of a row of swatches: a shade plane, a hue strip and its hex code. */
export function CustomShade({
  label,
  initial,
  onChange,
  onDone,
  children,
}: {
  label: string;
  initial: string;
  onChange: (hex: string) => void;
  onDone: () => void;
  /** Sits beside the hex code. */
  children?: ReactNode;
}) {
  const gt = useGT();
  const [hsv, setHsv] = useState(() => hexToHsv(initial));
  const [text, setText] = useState<string | null>(null);
  const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
  const update = (next: HsvColor) => {
    setHsv(next);
    setText(null);
    onChange(hsvToHex(next.h, next.s, next.v));
  };
  return (
    <div className="space-y-3 border-t border-border/60 pt-3">
      <ColorSaturationValuePlane label={label} value={hsv} onChange={update} />
      <ColorHueSlider
        label={gt`Accent color hue`}
        value={hsv.h}
        onChange={(h) => update({ ...hsv, h })}
      />
      <div className="flex items-center gap-2">
        <div className="w-24">
          <Input
            nativeInput
            size="compact"
            font="mono"
            aria-label={gt`Custom hex accent color`}
            value={text ?? hex.toUpperCase()}
            spellCheck={false}
            aria-invalid={text !== null && !/^#?[\da-f]{6}$/i.test(text)}
            onChange={(event) => {
              const raw = event.currentTarget.value.trim();
              setText(raw);
              if (!/^#?[\da-f]{6}$/i.test(raw)) return;
              const next = "#" + raw.replace("#", "").toLowerCase();
              setHsv(hexToHsv(next));
              onChange(next);
            }}
            onBlur={() => setText(null)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (event.currentTarget.getAttribute("aria-invalid") !== "true") onDone();
              }
            }}
          />
        </div>
        {children}
      </div>
    </div>
  );
}
