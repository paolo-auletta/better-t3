// @effect-diagnostics nodeBuiltinImport:off -- A tiny always-on Node service for the build-folder frontend, outside the Effect runtime.
/**
 * Serves the GitHub contribution calendar to a build-folder custom frontend, which has no Vite
 * dev server behind it. Run it with Node 24+ (type stripping), for example from launchd:
 *
 *   node --env-file-if-exists=../../.env scripts/github-contributions-server.ts
 *
 * The GitHub token stays in this process; the page only receives daily counts.
 */
import * as NodeHttp from "node:http";

import { createContributionsReader } from "../vite/githubContributionsData.ts";

/** Matches `GITHUB_CONTRIBUTIONS_SERVER_URL` in src/components/sidebar/SidebarGitHubActivity.tsx. */
const PORT = Number(process.env.T3CODE_GITHUB_CONTRIBUTIONS_PORT ?? 5734);
const PATH = "/github-contributions.json";
/** The desktop app's page origins (production and development builds). */
const DESKTOP_ORIGIN = /^t3code(?:-dev)?:\/\/app$/;

const read = createContributionsReader();

const server = NodeHttp.createServer((req, res) => {
  const origin = req.headers.origin;
  // Only the desktop app's page: browsers on other sites send their own origin and get nothing.
  if (typeof origin !== "string" || !DESKTOP_ORIGIN.test(origin)) {
    res.writeHead(403).end();
    return;
  }
  const cors = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
  if (req.method === "OPTIONS") {
    res.writeHead(204, { ...cors, "Access-Control-Allow-Methods": "GET" }).end();
    return;
  }
  if (req.method !== "GET" || req.url?.split("?")[0] !== PATH) {
    res.writeHead(404, cors).end();
    return;
  }
  read().then(
    (body) => {
      res.writeHead(200, {
        ...cors,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(body);
    },
    (error: unknown) => {
      console.warn(`[github-contributions] ${String(error)}`);
      res.writeHead(503, { ...cors, "Cache-Control": "no-store" }).end();
    },
  );
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[github-contributions] http://127.0.0.1:${PORT}${PATH}`);
});
