import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { browserSnapshots } from "./view/browser-data.js";
import { browserDiff, browserSource, ViewError } from "./view/browser-files.js";
import { openAgentTerminal, openBrowserTerminal } from "./view/browser-terminal.js";
import { changeCase, isCaseChange } from "./view/casebook-message.js";
import { changesMessage } from "./view/changes-message.js";
import { fromHome, unavailableTerminals } from "./view/terminal-targets.js";
import { knowledgeBaseAnchors } from "./flow-anchors.js";
import { changeReader, type ChangedSince } from "./flow-changes.js";
import type { KnowledgeBase } from "./knowledge-base.js";
import {
  noteQaResult,
  qaResultAt,
  qaResultsFile,
  readQaResults,
  recordQaResult,
  removeQaResults,
  type QaResult,
  type QaResults,
} from "./qa-results.js";
import { knowledgeBaseReader } from "./read-knowledge-base.js";

// Serve only the browser shell and the two local assets built from the shared React view.
const pages = new URL("../view/", import.meta.url);
const served: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html"],
  "/view.js": ["../dist/browser/webview.js", "text/javascript"],
  "/view.css": ["../dist/browser/webview.css", "text/css"],
  "/themes.css": ["themes.css", "text/css"],
};

export type View = { url: string; close: () => Promise<void> };

// Serves the web view of the knowledge base at the root of `repoRoot`. The
// files are read again on every request, so an edit shows on the next load.
// QA Results are kept under `home`, the Builder's home folder.
export async function startView(
  repoRoot: string,
  { port, home = os.homedir() }: { port: number; home?: string },
): Promise<View> {
  const read = knowledgeBaseReader();
  const snapshot = browserSnapshots(repoRoot, home, read);
  const server = http.createServer(async (req, res) => {
    const port = (server.address() as AddressInfo).port;
    const host = req.headers.host;
    const suffix = port === 80 ? "" : `:${port}`;
    if (host !== `localhost${suffix}` && host !== `127.0.0.1${suffix}`) {
      res.writeHead(403).end();
      return;
    }
    let url: URL;
    try { url = new URL(req.url ?? "/", `http://${host}`); }
    catch { res.writeHead(400).end(); return; }
    const { pathname } = url;
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    if (pathname.startsWith("/api/")) {
      try {
        if (req.headers.origin && req.headers.origin !== `http://${host}`) throw new ViewError(403, "Open Revelio on localhost.");
        if (req.method === "GET") {
          switch (pathname) {
            case "/api/view": return sendJson(res, 200, await snapshot());
            case "/api/changes": return sendJson(res, 200, await changesMessage(repoRoot, home, read(repoRoot).knowledgeBase));
            case "/api/handoff": return sendJson(res, 200, { unavailable: unavailableTerminals(home), app: fromHome(repoRoot, home) });
            case "/api/source": return sendJson(res, 200, await browserSource(repoRoot, url.searchParams, read(repoRoot)));
            case "/api/diff": return sendJson(res, 200, browserDiff(repoRoot, url.searchParams, read(repoRoot).knowledgeBase));
          }
        }
        if (pathname === "/api/casebook" && req.method === "POST") {
          const message: unknown = await body(req);
          if (!isCaseChange(message)) throw new ViewError(400, "Invalid Casebook change.");
          const refused = changeCase(repoRoot, home, message, read);
          if (refused) throw new ViewError(409, refused);
          return sendJson(res, 200, {});
        }
        if (pathname === "/api/terminal" && req.method === "POST") {
          const { check } = await body(req);
          if (typeof check !== "boolean") throw new ViewError(400, "Choose a terminal action.");
          await openBrowserTerminal(repoRoot, check);
          return sendJson(res, 200, {});
        }
        if (pathname === "/api/handoff" && req.method === "POST") {
          const { target, prompt } = await body(req);
          if ((target !== "claudeTerm" && target !== "codexTerm") || typeof prompt !== "string" || prompt.includes("\0"))
            throw new ViewError(400, "Choose where the prompt goes.");
          await openAgentTerminal(repoRoot, home, target, prompt);
          return sendJson(res, 200, {});
        }
        const file = qaResultsFile(repoRoot, home);
        const data = read(repoRoot);
        const reader = await changeReader(repoRoot, home, knowledgeBaseAnchors(data.knowledgeBase));
        try {
          if (pathname !== "/api/data") {
            await change(repoRoot, file, pathname, req, reader.changes, () => read(repoRoot).knowledgeBase);
            if (req.headers.prefer === "return=minimal") return sendJson(res, 200, {});
          }
          sendJson(res, 200, {
            ...data.knowledgeBase,
            problems: data.problems,
            changes: reader.changes,
            results: await shown(data.knowledgeBase, reader, readQaResults(file)),
            resultsFile: file ?? null,
          });
        } finally { reader.close(); }
      } catch (error) {
        sendJson(res, error instanceof ViewError ? error.status : 500, { error: (error as Error).message });
      }
      return;
    }
    const [file, type] = Object.hasOwn(served, pathname) ? served[pathname]! : [];
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    try {
      const asset = fs.readFileSync(new URL(file, pages));
      res.writeHead(200, { "content-type": `${type}; charset=utf-8` }).end(asset);
    } catch {
      res.writeHead(500).end("The web view assets are missing. Rebuild Revelio with npm run build.");
    }
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}/`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

const states = ["passed", "failed", "could-not-perform"] as const;

// A QA Result is only taken for a QA Step the Knowledge base has.
async function change(repoRoot: string, file: string | undefined, pathname: string, req: http.IncomingMessage, changes: Awaited<ReturnType<typeof changeReader>>["changes"], read: () => KnowledgeBase) {
  if (!["/api/result", "/api/note", "/api/result-reset"].includes(pathname) || req.method !== "POST")
    throw new ViewError(404, "Not found.");
  if (!file) throw new ViewError(409, "QA Results need a git repo with at least one commit.");
  const { flow, path: pathId, step, state, note = "" } = await body(req);
  if (typeof note !== "string") throw new ViewError(400, "A note is text.");

  const kb = read();
  const onPath = Object.hasOwn(kb.flows, String(flow)) ? kb.flows[flow]?.paths.find((path) => path.id === pathId) : undefined;
  if (!onPath) throw new ViewError(400, `No path ${pathId} on the Flow ${flow}.`);
  if (pathname === "/api/result-reset") return removeQaResults(file, { flow, path: pathId });
  if (!onPath.qa.steps.some((qaStep) => qaStep.id === step))
    throw new ViewError(400, `No QA Step ${step} on the path ${pathId} of the Flow ${flow}.`);

  const ref = { flow, path: pathId, step };
  if (pathname === "/api/note") noteQaResult(file, ref, note);
  else if (state === "not-checked") removeQaResults(file, ref);
  else if (states.includes(state)) recordQaResult(repoRoot, file, ref, changes.flows[flow]?.uncommitted ?? false, { state, note });
  else throw new ViewError(400, `A QA Step is not-checked, ${states.join(", ")}.`);
}

async function body(req: http.IncomingMessage) {
  if (req.headers["content-type"] !== "application/json") throw new ViewError(415, "Send JSON.");
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 1_048_576) throw new ViewError(413, "The request is too large.");
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new ViewError(400, "Send JSON.");
  }
}

// The results of the QA Steps the knowledge base has now, each with what has
// happened to its Flow since. A result whose Flow, path or QA Step is gone
// stays in the file and is not shown.
async function shown(
  kb: KnowledgeBase,
  reader: Awaited<ReturnType<typeof changeReader>>,
  results: QaResults,
) {
  const since = reader.sinceReader;
  const out: Record<string, Record<string, Record<string, QaResult & { since: ChangedSince }>>> = {};
  for (const [flow, content] of Object.entries(kb.flows))
    for (const path of content?.paths ?? [])
      for (const { id: step } of path.qa?.steps ?? []) {
        const result = step === undefined ? undefined : qaResultAt(results, { flow, path: path.id, step });
        if (result)
          ((out[flow] ??= {})[path.id] ??= {})[step!] = {
            ...result,
            since: await since(flow, result),
          };
      }
  return out;
}

// Flow change data uses code Anchors from each commit's Knowledge base
// version; edits to Flow and Part YAML files never count as code changes.
