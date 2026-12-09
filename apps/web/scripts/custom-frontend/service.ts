// @effect-diagnostics nodeBuiltinImport:off -- A tiny always-on Node service run by launchd, outside the Effect runtime.
/**
 * Serves the sidebar's GitHub calendar (GET /github-contributions.json) and the frontend switch
 * (GET /frontend, POST /frontend/{toggle,custom,standard}) to the desktop app's pages only.
 */
import * as NodeHttp from "node:http";

import { createContributionsReader } from "../../vite/githubContributionsData.ts";
import { SERVICE_PORT, refreshStandard, status, toggle, use } from "./frontendSwitch.ts";

/** The desktop app's page origins (production and development builds). */
const DESKTOP_ORIGIN = /^t3code(?:-dev)?:\/\/app$/;

const readContributions = createContributionsReader();

const server = NodeHttp.createServer((req, res) => {
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !DESKTOP_ORIGIN.test(origin)) {
    res.writeHead(403).end();
    return;
  }
  const headers = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
  const json = (code: number, body: string) => {
    res.writeHead(code, {
      ...headers,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(body);
  };
  const path = req.url?.split("?")[0];
  if (req.method === "OPTIONS") {
    res.writeHead(204, { ...headers, "Access-Control-Allow-Methods": "GET, POST" }).end();
    return;
  }
  if (req.method === "GET" && path === "/github-contributions.json") {
    readContributions().then(
      (body) => json(200, body),
      (error: unknown) => {
        console.warn(`[github-contributions] ${String(error)}`);
        res.writeHead(503, { ...headers, "Cache-Control": "no-store" }).end();
      },
    );
    return;
  }
  if (req.method === "GET" && path === "/frontend") {
    json(200, JSON.stringify(status()));
    return;
  }
  const action =
    req.method === "POST"
      ? /^\/frontend\/(toggle|custom|standard)$/.exec(path ?? "")?.[1]
      : undefined;
  if (action) {
    try {
      const mode = action === "toggle" ? toggle() : use(action as "custom" | "standard");
      json(200, JSON.stringify({ mode }));
    } catch (error) {
      console.warn(`[frontend] ${String(error)}`);
      json(409, JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    }
    return;
  }
  res.writeHead(404, headers).end();
});

server.listen(SERVICE_PORT, "127.0.0.1", () => {
  console.log(`[custom-frontend] http://127.0.0.1:${SERVICE_PORT}`);
  // Keep a standard copy ready, so the first ⌃⌥⌘F switches instantly.
  try {
    refreshStandard();
  } catch (error) {
    console.warn(`[frontend] ${String(error)}`);
  }
});
