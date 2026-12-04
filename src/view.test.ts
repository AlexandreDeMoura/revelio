import fs from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { commitAll, hostRepo, knowledgeBase, partWithAnchor } from "./testing/host-repo.js";
import { caseEntry } from "./testing/cases.js";
import { flag, flowWith } from "./testing/flags.js";
import { casebookMessage, changeCase } from "./view/casebook-message.js";
import { recordActivity } from "./activity.js";
import { qaResultsFile, recordQaResult } from "./qa-results.js";
import { startView, type View } from "./view.js";

const flow = `name: Approve a tool call
area: chat
actor: member
goal: Let the agent run a tool that needs approval.
trigger: The agent decides to call a tool marked "needs approval".
outcome: The tool has run.
steps:
  - id: ask
    sees: The tool step opens with Approve and Deny buttons.
    system: The run ends with status "interrupted".
    parts: [tool-approval]
  - id: decide
    does: Clicks Approve.
    parts: [tool-approval]
  - id: finish
    sees: The reply continues to its end.
qa:
  setup:
    - Sign in as a Member.
  steps:
    - do: Click Approve.
      expect: The agent finishes its reply.
`;

const views: View[] = [];
afterEach(async () => {
  for (const view of views.splice(0)) await view.close();
});

// Starts the web view on a throwaway host repo and reads what it sends the page.
async function view(files: Record<string, string>) {
  const root = hostRepo(files);
  const home = hostRepo({});
  const started = await startView(root, { port: 0, home });
  views.push(started);
  const get = (path: string) => fetch(new URL(path, started.url));
  return { root, home, url: started.url, get, data: async () => (await get("/api/data")).json() };
}

test("a Flow is sent under its file name, with its Area and its main path", async () => {
  const { data } = await view({ "knowledge-base/flows/approve-a-tool-call.yaml": flow });

  const sent = (await data()).flows["approve-a-tool-call"];

  expect(sent.name).toBe("Approve a tool call");
  expect(sent.area).toBe("chat");
  expect(sent.paths).toHaveLength(1);
  expect(sent.paths[0]).toMatchObject({ id: "main", name: "Main path", outcome: "The tool has run." });
  expect(sent.paths[0].steps.map((step: { id: string }) => step.id)).toEqual(["ask", "decide", "finish"]);
  expect(sent.paths[0].qa.steps).toEqual([{ do: "Click Approve.", expect: "The agent finishes its reply." }]);
});

const denyVariant = `variants:
  - id: deny
    name: The Member denies the call
    diverges_at: decide
    when: The Member clicks Deny instead of Approve.
    outcome: The tool was never run.
    steps:
      - id: decide
        does: Clicks Deny.
        parts: [tool-approval]
      - id: refuse
        sees: The tool step shows DENIED.
    qa:
      setup:
        - Same as the main path.
      steps:
        - do: Click Deny.
          expect: The tool step shows DENIED.
`;

test("a Variant is sent as a path that starts with the main path's Steps before it diverges", async () => {
  const { data } = await view({ "knowledge-base/flows/approve-a-tool-call.yaml": flow + denyVariant });

  const [main, deny] = (await data()).flows["approve-a-tool-call"].paths;

  expect(main.steps.map((step: { id: string }) => step.id)).toEqual(["ask", "decide", "finish"]);
  expect(deny).toMatchObject({
    id: "deny",
    name: "The Member denies the call",
    when: "The Member clicks Deny instead of Approve.",
    outcome: "The tool was never run.",
    divergesAt: 1,
    qa: { setup: ["Same as the main path."], steps: [{ do: "Click Deny.", expect: "The tool step shows DENIED." }] },
  });
  expect(deny.steps).toEqual([
    {
      id: "ask",
      sees: "The tool step opens with Approve and Deny buttons.",
      system: 'The run ends with status "interrupted".',
      parts: ["tool-approval"],
      shared: true,
    },
    { id: "decide", does: "Clicks Deny.", parts: ["tool-approval"] },
    { id: "refuse", sees: "The tool step shows DENIED." },
  ]);
});

test("a Variant that diverges at a Step the main path does not have is sent with its own Steps only", async () => {
  const { data } = await view({
    "knowledge-base/flows/approve-a-tool-call.yaml": flow + denyVariant.replace("diverges_at: decide", "diverges_at: choose"),
  });

  const [, deny] = (await data()).flows["approve-a-tool-call"].paths;

  expect(deny.steps.map((step: { id: string }) => step.id)).toEqual(["decide", "refuse"]);
  expect(deny).not.toHaveProperty("divergesAt");
});

test("Actors, Areas and Parts are sent by id, with the host repo's folder and name", async () => {
  const { root, data } = await view({
    "knowledge-base/actors.yaml": "member:\n  name: Member\n  is: A signed-in person.\n",
    "knowledge-base/areas.yaml": "chat:\n  name: Chat\n  is: Talking to an agent in a thread.\n",
    "knowledge-base/flows/approve-a-tool-call.yaml": flow,
    "knowledge-base/parts/tool-approval.yaml": partWithAnchor("web/src/tool-step.tsx#ToolStep", "screen"),
  });

  const sent = await data();

  expect(sent.actors).toEqual({ member: { name: "Member", is: "A signed-in person." } });
  expect(sent.areas).toEqual({ chat: { name: "Chat", is: "Talking to an agent in a thread." } });
  expect(sent.parts["tool-approval"]).toEqual({
    name: "Tool approval",
    is: "Stops the agent before it runs a tool that needs approval.",
    anchors: [{ label: "The tool step and its buttons", at: "web/src/tool-step.tsx#ToolStep", side: "screen" }],
  });
  expect(sent.repo).toEqual({ name: path.basename(root), root });
});

test("an Area is sent with its Flows to write, by id", async () => {
  const { data } = await view({
    "knowledge-base/areas.yaml":
      "chat:\n  name: Chat\n  is: Talking to an agent in a thread.\n  flows_to_write:\n    start-a-thread:\n      name: Start a thread\n      is: A Member opens a thread.\n",
  });

  expect((await data()).areas.chat.flows_to_write).toEqual({
    "start-a-thread": { name: "Start a thread", is: "A Member opens a thread." },
  });
});

test("a Mapping record beside the knowledge base files is left out of what is sent", async () => {
  const { get, data } = await view({
    "knowledge-base/areas.yaml": "chat:\n  name: Chat\n  is: Talking to an agent in a thread.\n",
    "knowledge-base/flows/approve-a-tool-call.yaml": flow,
    "knowledge-base/mapping-record.md": "# Mapping record\n\n| Area | Is |\n|---|---|\n| Chat: | - [ a\n",
  });

  expect((await get("/api/data")).status).toBe(200);
  const sent = await data();
  expect(Object.keys(sent.flows)).toEqual(["approve-a-tool-call"]);
  expect(Object.keys(sent.areas)).toEqual(["chat"]);
  expect(JSON.stringify(sent)).not.toContain("Mapping record");
});

test("the browser keeps a Flow and Part readable while their files are being updated", async () => {
  const file = "knowledge-base/flows/approve-a-tool-call.yaml";
  const part = "knowledge-base/parts/tool-approval.yaml";
  const other = "knowledge-base/flows/other.yaml";
  const pending = "knowledge-base/flows/new.yaml";
  const { root, get, url, data } = await view({ ...knowledgeBase("tool.ts", "screen"), "tool.ts": "export const tool = true;\n", [other]: flow });
  commitAll(root, "First");
  const snapshot = async () => {
    const response = await get("/api/view");
    expect(response.status).toBe(200);
    return (await response.json()).messages.find((message: { type: string }) => message.type === "knowledgeBase");
  };
  await snapshot();
  fs.writeFileSync(path.join(root, file), "name: [unclosed\n");
  fs.writeFileSync(path.join(root, part), "");
  fs.writeFileSync(path.join(root, pending), "name: Still writing\n");
  fs.writeFileSync(path.join(root, other), flow.replace("Approve a tool call", "Another Flow"));
  fs.appendFileSync(path.join(root, "tool.ts"), "// Changed while the agent is writing\n");

  const during = await snapshot();
  expect(during.knowledgeBase.flows["approve-a-tool-call"].name).toBe("Approve a tool call");
  expect(during.knowledgeBase.parts["tool-approval"].anchors[0].at).toBe("tool.ts");
  expect(during.knowledgeBase.flows.other.name).toBe("Another Flow");
  expect(during.knowledgeBase.flows).not.toHaveProperty("new");
  expect(during.problems.map(({ file }: { file: string }) => file)).toEqual([file, pending, part]);
  expect((await get("/api/source?at=tool.ts")).status).toBe(200);
  expect((await (await get("/api/changes")).json()).flows["approve-a-tool-call"]).toMatchObject({ uncommitted: true });

  const recorded = await fetch(new URL("/api/result", url), {
    method: "POST",
    headers: { "content-type": "application/json", prefer: "return=minimal" },
    body: JSON.stringify({ flow: "approve-a-tool-call", path: "main", step: "approve", state: "passed" }),
  });
  expect(recorded.status).toBe(200);
  expect((await data()).results["approve-a-tool-call"].main.approve.state).toBe("passed");

  fs.writeFileSync(path.join(root, file), flow.replace("Approve a tool call", "Approve the tool call"));
  fs.rmSync(path.join(root, pending));
  fs.rmSync(path.join(root, part));
  const after = await snapshot();
  expect(after.knowledgeBase.flows["approve-a-tool-call"].name).toBe("Approve the tool call");
  expect(after.knowledgeBase.parts).not.toHaveProperty("tool-approval");
  expect(after.problems).toEqual([]);
});

test("the page is served with its script, its stylesheet and its themes, and nothing else", async () => {
  const { get } = await view({ "knowledge-base/flows/approve-a-tool-call.yaml": flow });

  const page = await get("/");
  const script = await get("/view.js");
  const styles = await get("/view.css");
  const themes = await get("/themes.css");

  expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
  const html = await page.text();
  expect(html).toContain('id="root"');
  expect(html).toContain('src="/view.js"');
  expect(html.indexOf('href="/themes.css"')).toBeGreaterThan(-1);
  expect(html.indexOf('href="/themes.css"')).toBeLessThan(html.indexOf('href="/view.css"'));
  expect(script.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  expect(script.status).toBe(200);
  expect(styles.headers.get("content-type")).toBe("text/css; charset=utf-8");
  expect(styles.status).toBe(200);
  expect(themes.headers.get("content-type")).toBe("text/css; charset=utf-8");
  expect(themes.status).toBe(200);
  expect((await get("/../package.json")).status).toBe(404);
  expect((await get("/view.ts")).status).toBe(404);
});

test("the web view serves all of its presentation assets locally", async () => {
  const { get } = await view({});
  const html = await (await get("/")).text();
  const assets = [...html.matchAll(/<(?:link|script)\b[^>]*(?:href|src)="([^"]+)"/g)].map((match) => match[1]!);

  expect(assets.length).toBeGreaterThan(0);
  for (const asset of assets) {
    expect(asset).toMatch(/^\/(?!\/)/);
    const response = await get(asset);
    expect(response.status).toBe(200);
    const source = await response.text();
    if (asset.endsWith(".css")) expect(source).not.toMatch(/@import\b|url\(\s*["']?(?:https?:)?\/\//);
  }
});

test("the browser can load the Overview, Happening now, QA Results and Changes separately", async () => {
  const { root, get } = await view(knowledgeBase("tool.ts#ToolStep", "screen"));
  const initial = await (await get("/api/view")).json();
  expect(initial.messages).toContainEqual(expect.objectContaining({ type: "knowledgeBase" }));
  expect(initial.messages).toContainEqual({ type: "qaResults", results: null });
  expect(initial.messages).toContainEqual({ type: "casebook", state: { kind: "nowhere" } });
  expect(initial.messages).toContainEqual({ type: "activity", events: [], mapping: null, sessions: null });
  fs.writeFileSync(path.join(root, "tool.ts"), "export function ToolStep() {}\n");
  const sha = commitAll(root, "Add the tool");
  expect((await (await get("/api/changes")).json()).recent[0]).toMatchObject({ sha });
  const committed = await (await get("/api/view")).json();
  expect(committed.changesKey).not.toBe(initial.changesKey);
  fs.appendFileSync(path.join(root, "tool.ts"), "// saved\n");
  expect((await (await get("/api/view")).json()).changesKey).not.toBe(committed.changesKey);
});

test("an Anchor opens its definition and only exposes a file named by the Knowledge base", async () => {
  const { root, get } = await view({ ...knowledgeBase("tool.ts#ToolStep", "screen"), "tool.ts": "// tool\nexport function ToolStep() {}\n" });
  const source = await (await get("/api/source?at=tool.ts%23ToolStep")).json();
  expect(source).toMatchObject({ file: "tool.ts", line: 2, text: expect.stringContaining("function ToolStep") });
  expect((await get("/api/source?flow=approve-a-tool-call")).status).toBe(200);
  expect((await get("/api/source?at=../secret")).status).toBe(404);
  expect((await get("/api/source?at=package.json")).status).toBe(404);
  fs.unlinkSync(path.join(root, "tool.ts"));
  fs.symlinkSync(process.execPath, path.join(root, "tool.ts"));
  expect((await get("/api/source?at=tool.ts%23ToolStep")).status).toBe(404);
});

test("the browser shows the selected commit files and the current code diff", async () => {
  const { root, get } = await view({ ...knowledgeBase("tool.ts", "screen"), "tool.ts": "first\n", "other.txt": "elsewhere\n" });
  const sha = commitAll(root, "First");
  const committed = await (await get(`/api/diff?sha=${sha}&file=tool.ts`)).json();
  expect(committed.text).toContain("+first");
  expect(committed.text).not.toContain("elsewhere");
  fs.writeFileSync(path.join(root, "tool.ts"), "second\n");
  const working = await (await get("/api/diff?file=tool.ts")).json();
  expect(working.text).toContain("-first");
  expect(working.text).toContain("+second");
  expect((await get("/api/diff?sha=--all")).status).toBe(400);
});

test("the browser picks up QA Results and activity written outside its session", async () => {
  const { root, home, get } = await view(knowledgeBase("tool.ts", "screen"));
  commitAll(root, "Initial map");
  const before = await (await get("/api/view")).json();
  const flow = "approve-a-tool-call";
  recordQaResult(root, qaResultsFile(root, home)!, { flow, path: "main", step: "approve" }, false, { state: "failed", note: "No reply" });
  recordActivity(root, home, { by: "terminal", event: "check", passed: true, problems: 0 });
  const after = await (await get("/api/view")).json();
  expect(after.messages).toContainEqual(expect.objectContaining({
    type: "qaResults", results: { [flow]: { main: { approve: { state: "failed", note: "No reply", date: expect.any(String) } } } },
  }));
  expect(after.messages).toContainEqual(expect.objectContaining({
    type: "activity", events: [expect.objectContaining({ by: "terminal", event: "check", passed: true })],
  }));
  expect(after.changesKey).toBe(before.changesKey);
});

test("terminal actions require local JSON and a recognized operation", async () => {
  const { url } = await view({});
  const terminal = new URL("/api/terminal", url);
  const post = (headers: Record<string, string>, body: string) => fetch(terminal, { method: "POST", headers, body });
  expect((await post({ "content-type": "text/plain" }, "{}")).status).toBe(415);
  expect((await post({ "content-type": "application/json", origin: "https://example.com" }, "{}")).status).toBe(403);
  expect((await post({ "content-type": "application/json" }, '{"command":"anything"}')).status).toBe(400);
});

test("the browser and VS Code see each other's Rulings, follow-ups and undo", async () => {
  const { root, home, get, url } = await view({
    ...knowledgeBase("src/tool.ts#run", "backend"),
    "knowledge-base/flows/approve-a-tool-call.yaml": flowWith(flag),
  });
  commitAll(root, "first");
  const post = (body: object) => fetch(new URL("/api/casebook", url), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const entry = { ...caseEntry, ruling: { kind: "intended" } } as const;
  const judgment = { type: "judgeCase", flag: flag.id, entry, was: null };
  const undo = { type: "undoCase", flag: flag.id, to: null };
  expect((await post(judgment)).status).toBe(200);
  expect(casebookMessage(root, home).state).toEqual({ kind: "kept", cases: { [flag.id]: entry } });

  const followUp = { prompt: "Record this in the Flow.", date: "2026-12-01T10:00:00Z" };
  expect(changeCase(root, home, { type: "followUpCase", flag: flag.id, was: entry.date, followUp })).toBeUndefined();
  expect((await post({ ...undo, was: entry.date })).status).toBe(409);
  expect((await (await get("/api/view")).json()).messages).toContainEqual({
    type: "casebook", state: { kind: "kept", cases: { [flag.id]: { ...entry, followUp } } },
  });
  expect((await post({ ...judgment, entry: null, was: followUp.date })).status).toBe(400);
  const handed = { ...followUp, date: "2026-12-01T11:00:00Z", handedTo: "copy" };
  expect((await post({ type: "followUpCase", flag: flag.id, was: followUp.date, followUp: handed })).status).toBe(200);
  expect((await post({ ...undo, was: handed.date })).status).toBe(200);
  expect(casebookMessage(root, home).state).toEqual({ kind: "kept", cases: {} });
});

test("opens the unreadable Flow file named on the Cases page", async () => {
  const { get } = await view({ "knowledge-base/flows/nested/broken.yaml": "bad: [" });
  expect(await (await get("/api/source?flow=nested%2Fbroken")).json()).toMatchObject({
    file: "knowledge-base/flows/nested/broken.yaml", text: "bad: [",
  });
});
