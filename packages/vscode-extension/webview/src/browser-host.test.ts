// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { caseEntry } from "../../../../src/testing/cases.js";
import type { HandoffTarget } from "../../../../src/view/handoff.js";
import type { ExtensionMessage } from "../../src/messages";
import { browserHost } from "./browser-host";

afterEach(() => vi.unstubAllGlobals());

describe("handing a prompt to an agent", () => {
  const clipboard = { writeText: vi.fn<(text: string) => Promise<void>>() };
  const missing = { reason: "Revelio can’t find codex on this computer." };
  let post: (init: RequestInit) => Promise<Response> | Response;

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    clipboard.writeText.mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard });
    post = () => Response.json({});
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url !== "/api/handoff") throw new Error(url);
      return init.method === "POST" ? post(init) : Response.json({ unavailable: { codexTerm: missing }, app: "~/code/pantry" });
    }));
  });

  function listen() {
    const host = browserHost(vi.fn());
    const received: ExtensionMessage[] = [];
    // The page listens first, then the pop-up.
    const stops = [host.onMessage(() => {}), host.onMessage(message => received.push(message))];
    onTestFinished(() => stops.forEach(stop => stop()));
    const next = async (send: () => void) => {
      const before = received.length;
      send();
      await vi.waitFor(() => expect(received.length).toBe(before + 1));
      return received.at(-1)!;
    };
    const targets = () => next(() => host.post({ type: "readHandoffTargets" }));
    const hand = async (target: HandoffTarget, prompt = "/map-the-app") => {
      const message = await next(() => host.post({ type: "handOff", target, prompt }));
      if (message.type !== "handedOff") throw new Error(message.type);
      return message.outcome;
    };
    return { host, targets, hand, next };
  }
  const posted = () => vi.mocked(fetch).mock.calls.flatMap(([, init]) => init?.method === "POST" ? [JSON.parse(init.body as string)] : []);

  it("says what the server cannot find", async () => {
    const { targets } = listen();
    expect(await targets()).toMatchObject({
      type: "handoffTargets",
      unavailable: { codexTerm: missing },
      last: null,
    });
  });

  it("offers no terminal when the server does not answer", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    const message = await listen().targets();
    expect(message).toMatchObject({ unavailable: { claudeTerm: { reason: expect.stringContaining("didn’t answer") }, codexTerm: {} } });
    expect(message).not.toHaveProperty("unavailable.copy");
  });

  it("copies the prompt, then asks the server for a terminal, and remembers it", async () => {
    const { hand, targets } = listen();
    await targets();
    expect(await hand("claudeTerm", "I saw: “x”\n$HOME")).toEqual({ opened: true, copied: true, app: "~/code/pantry" });
    expect(clipboard.writeText).toHaveBeenCalledWith("I saw: “x”\n$HOME");
    expect(posted()).toEqual([{ target: "claudeTerm", prompt: "I saw: “x”\n$HOME" }]);
    expect(await targets()).toMatchObject({ last: "claudeTerm" });
    expect(await hand("codexTerm", "$map-the-app")).toMatchObject({ opened: true });
    expect(await targets()).toMatchObject({ last: "codexTerm" });
  });

  it("copies while the browser still counts the click", () => {
    listen().host.post({ type: "handOff", target: "claudeTerm", prompt: "/map-the-app" });
    expect(clipboard.writeText).toHaveBeenCalled();
  });

  it("says why a terminal did not open, and does not remember it", async () => {
    const { hand, targets } = listen();
    post = () => Response.json({ error: "No desktop terminal was found on this computer." }, { status: 500 });
    expect(await hand("codexTerm")).toMatchObject({ opened: false, copied: true, why: "No desktop terminal was found on this computer." });
    post = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await hand("claudeTerm")).toMatchObject({ opened: false, why: expect.stringContaining("didn’t answer") });
    expect(await targets()).toMatchObject({ last: null });
  });

  it("opens no Codex without the prompt to paste, but still types it in Claude Code", async () => {
    clipboard.writeText.mockRejectedValue(new Error("not allowed"));
    const { hand, host, next } = listen();
    expect(await hand("copy")).toMatchObject({ opened: null, copied: false });
    expect(await hand("codexTerm")).toMatchObject({ opened: null, copied: false });
    expect(posted()).toEqual([]);
    expect(await hand("claudeTerm")).toMatchObject({ opened: true, copied: false });
    expect(await next(() => host.post({ type: "copyPrompt", prompt: "x" }))).toEqual({ type: "promptCopied", copied: false });
  });

  it("only copies the prompt when asked to", async () => {
    const { hand, targets } = listen();
    expect(await hand("copy")).toMatchObject({ opened: null, copied: true });
    expect(posted()).toEqual([]);
    expect(await targets()).toMatchObject({ last: "copy" });
  });

  it("forgets a last place the browser does not offer", async () => {
    localStorage.setItem("revelio-handoff-target", "claudeExt");
    expect(await listen().targets()).toMatchObject({ last: null });
  });

  it("keeps reading for the page once the pop-up is closed", async () => {
    vi.mocked(fetch).mockImplementation(async url => Response.json(url === "/api/view" ? { messages: [], changesKey: "x" } : {}));
    const host = browserHost(vi.fn());
    const stopPage = host.onMessage(() => {});
    host.onMessage(() => {})();
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/view", {}));
    stopPage();
  });
});

it("sends a note after its pending QA Result and reads back the saved results", async () => {
  const calls: string[] = [];
  let release!: (response: Response) => void;
  const result = new Promise<Response>(resolve => { release = resolve; });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    if (url === "/api/result") return result;
    if (url === "/api/view") return Response.json({ messages: [{ type: "qaResults", results: {} }], changesKey: "commit" });
    if (url === "/api/changes") return Response.json({ type: "changes", flows: {}, recent: [], newFlows: [] });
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

it("keeps Casebook writes in order and restores the saved Ruling after a conflict", async () => {
  const snapshot = (cases: object) => Response.json({
    messages: [{ type: "casebook", state: { kind: "kept", cases } }], changesKey: "commit",
  });
  let finishPoll!: (response: Response) => void;
  let finishWrite!: (response: Response) => void;
  const oldPoll = new Promise<Response>(resolve => { finishPoll = resolve; });
  const firstWrite = new Promise<Response>(resolve => { finishWrite = resolve; });
  const write = vi.fn().mockReturnValueOnce(firstWrite)
    .mockResolvedValueOnce(Response.json({ error: "changed in another window" }, { status: 409 }));
  const saved = { one: caseEntry };
  const poll = vi.fn().mockReturnValueOnce(oldPoll).mockImplementation(() => snapshot(saved));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/casebook") return write(JSON.parse(init.body as string));
    if (url === "/api/view") return poll();
    return Response.json({ type: "changes", flows: {}, recent: [], newFlows: [] });
  });
  const detail = vi.fn();
  const host = browserHost(detail);
  const received = vi.fn();
  const stop = host.onMessage(received);
  onTestFinished(stop);
  host.post({ type: "ready" });
  const judge = { type: "judgeCase", flag: "one", entry: caseEntry, was: null } as const;
  const undo = { type: "undoCase", flag: "one", to: null, was: caseEntry.date } as const;
  host.post(judge);
  host.post(undo);
  await vi.waitFor(() => expect(write.mock.calls).toEqual([[judge]]));
  finishPoll(snapshot({}));
  await vi.waitFor(() => expect(received).toHaveBeenCalledWith(expect.objectContaining({ type: "changes" })));
  expect(received).not.toHaveBeenCalledWith(expect.objectContaining({ type: "casebook" }));
  finishWrite(Response.json({}));
  await vi.waitFor(() => expect(received).toHaveBeenCalledWith({ type: "casebook", state: { kind: "kept", cases: saved } }));
  expect(write.mock.calls).toEqual([[judge], [undo]]);
  expect(detail).toHaveBeenCalledWith(expect.objectContaining({ text: "changed in another window" }));
});
