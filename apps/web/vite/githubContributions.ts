import { DESKTOP_FRONTEND_HEADER } from "@t3tools/shared/devProxy";
import type { Plugin } from "vite-plus";

import { createContributionsReader } from "./githubContributionsData";

/** Served by the dev server and emitted into builds, so both custom frontend modes can read it. */
export const GITHUB_CONTRIBUTIONS_PATH = "/github-contributions.json";

export function githubContributionsPlugin(): Plugin {
  const read = createContributionsReader();

  return {
    name: "t3code:github-contributions",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== "GET" || req.url?.split("?")[0] !== GITHUB_CONTRIBUTIONS_PATH) {
          return next();
        }
        // Only the desktop app's signed requests: other local processes and browsers get nothing.
        if (typeof req.headers[DESKTOP_FRONTEND_HEADER] !== "string") {
          res.writeHead(404).end();
          return;
        }
        read().then(
          (body) => {
            res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
            res.end(body);
          },
          (error: unknown) => {
            server.config.logger.warn(`[github-contributions] ${String(error)}`);
            res.writeHead(503, { "Cache-Control": "no-store" }).end();
          },
        );
      });
    },
    async generateBundle() {
      // A build folder has no server, so it carries a snapshot taken at build time.
      const body = await read().catch(() => undefined);
      if (body)
        this.emitFile({
          type: "asset",
          fileName: GITHUB_CONTRIBUTIONS_PATH.slice(1),
          source: body,
        });
    },
  };
}
