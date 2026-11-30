// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type { ExtensionMessage } from "../../src/messages";
import { browserHost, type BrowserDetail } from "./browser-host";

afterEach(() => vi.unstubAllGlobals());

it("keeps a cancelled agent prompt available and reports a completed handoff", async () => {
  const show = vi.fn<(detail: BrowserDetail) => void>();
  const host = browserHost(show);
  const first = host.askAgent!("/map-the-app");
  const dialog = show.mock.lastCall![0];
  expect(dialog.text).toBe("$map-the-app");
  expect(dialog.links!.map(link => [link.label, new URL(link.url).searchParams.get("prompt")])).toEqual([
    ["Open in Codex", "$map-the-app"], ["Open in Claude Code", "/map-the-app"],
  ]);
  dialog.onHandoff!(false);
  expect(await first).toBe(false);
  const second = host.askAgent!("Why does this Part wait?");
  expect(show.mock.lastCall![0].text).toBe("Why does this Part wait?");
  show.mock.lastCall![0].onHandoff!(true);
  expect(await second).toBe(true);
});

it("sends a note after its pending QA Result and reads back the saved results", async () => {
  const calls: string[] = [];
  let release!: (response: Response) => void;
  const result = new Promise<Response>(resolve => { release = resolve; });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    if (url === "/api/result") return result;
    if (url === "/api/view") return Response.json({ messages: [{ type: "qaResults", results: {} }], changesKey: "commit" });
    if (url === "/api/changes") return Response.json({ type: "changes", flows: {}, recent: [], uncommitted: {}, newFlows: [] });
    return Response.json({});
  }));
  const host = browserHost(vi.fn());
  const received = vi.fn<(message: ExtensionMessage) => void>();
  const stop = host.onMessage(received);
  try {
    const step = { flow: "save", path: "main", step: "confirm" };
    host.post({ type: "recordQaResult", ...step, state: "passed", note: "" });
    host.post({ type: "noteQaResult", ...step, note: "Saved" });
    await vi.waitFor(() => expect(calls).toEqual(["/api/result"]));
    release(Response.json({}));
    await vi.waitFor(() => expect(received).toHaveBeenCalledWith({ type: "qaResults", results: {} }));
    expect(calls.slice(0, 3)).toEqual(["/api/result", "/api/note", "/api/view"]);
  } finally { stop(); }
});
