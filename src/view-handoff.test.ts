import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { hostRepo } from "./testing/host-repo.js";
import { startView, type View } from "./view.js";
import { openAgentTerminal } from "./view/browser-terminal.js";

// Nothing opens on this computer.
vi.mock("./view/browser-terminal.js", () => ({ openAgentTerminal: vi.fn(), openBrowserTerminal: vi.fn() }));
const opened = vi.mocked(openAgentTerminal);

let view: View;
let root: string;
let home: string;
beforeEach(async () => {
  opened.mockReset();
  root = hostRepo({});
  home = hostRepo({});
  view = await startView(root, { port: 0, home });
});
afterEach(() => view.close());

const post = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
  fetch(new URL("/api/handoff", view.url), { method: "POST", headers, body: JSON.stringify(body) });

test("the browser hands a prompt to an agent in a terminal of the app", async () => {
  const prompt = "I saw: “x”\n$HOME";
  expect((await post({ target: "claudeTerm", prompt })).status).toBe(200);
  expect(opened).toHaveBeenCalledWith(root, home, "claudeTerm", prompt);
});

test("the browser is told why no terminal opened", async () => {
  opened.mockRejectedValue(new Error("No desktop terminal was found on this computer."));
  const response = await post({ target: "codexTerm", prompt: "$map-the-app" });
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "No desktop terminal was found on this computer." });
});

test("only the page can hand over a prompt, and only to an agent in a terminal", async () => {
  const good = { target: "claudeTerm", prompt: "/map-the-app" };
  expect((await post(good, { "content-type": "text/plain" })).status).toBe(415);
  expect((await post(good, { "content-type": "application/json", origin: "https://example.com" })).status).toBe(403);
  expect((await post({ ...good, target: "claudeExt" })).status).toBe(400);
  expect((await post({ target: "claudeTerm" })).status).toBe(400);
  expect((await post({ ...good, prompt: "a\0b" })).status).toBe(400);
  expect(opened).not.toHaveBeenCalled();
});

test("the browser learns which agents this computer lacks and what the app's folder is called", async () => {
  const says = await (await fetch(new URL("/api/handoff", view.url))).json();
  expect(says).toEqual({ unavailable: expect.any(Object), app: root });
  expect(says.unavailable).not.toHaveProperty("copy");
});
