import type { Plugin } from "vite-plus";
import * as NodeURL from "node:url";

const REPLACEMENT = NodeURL.fileURLToPath(
  new URL("../src/icons/lucideReplacement.tsx", import.meta.url),
);
// Project icons are saved by Lucide name, so their picker keeps the whole Lucide set.
const KEEPS_LUCIDE =
  /[\\/]src[\\/](?:icons[\\/]lucideReplacement\.tsx|lib[\\/]lucideIconByName\.ts)$/;

/** Draws the app's "lucide-react" icons from `src/icons`, without touching the components. */
export function iconSetPlugin(): Plugin {
  return {
    name: "t3code:icon-set",
    enforce: "pre",
    resolveId(source, importer) {
      if (source !== "lucide-react" || importer === undefined) return null;
      const file = importer.split("?", 1)[0]!;
      if (/[\\/]node_modules[\\/]/.test(file) || KEEPS_LUCIDE.test(file)) return null;
      return REPLACEMENT;
    },
  };
}
