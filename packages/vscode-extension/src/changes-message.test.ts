import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commitAll, flow, git, hostRepo, knowledgeBase } from "../../../src/testing/host-repo.js";
import { changesMessage } from "../../../src/view/changes-message.js";

const flowId = "approve-a-tool-call";
const codeFile = "web/src/tool-step.tsx";
const home = () => fs.mkdtempSync(path.join(os.tmpdir(), "revelio-home-"));

// An app whose one Flow names a Part pointing into one code file.
function app() {
  return hostRepo({ ...knowledgeBase(`${codeFile}#ToolStep`, "screen"), [codeFile]: "export function ToolStep() {}\n" });
}

// Writes another Flow file, not committed.
const writeAFlow = (root: string, id: string) => fs.writeFileSync(path.join(root, "knowledge-base/flows", `${id}.yaml`), flow);

const changeTheCode = (root: string) =>
  fs.writeFileSync(path.join(root, codeFile), "export function ToolStep() {\n  return 1;\n}\n");

describe("changesMessage", () => {
  it("sends the last commit that changed each Flow, read as the web view reads it", async () => {
    const root = app();
    commitAll(root, "first");
    changeTheCode(root);
    const second = commitAll(root, "Make the tool step return one");

    const message = await changesMessage(root, home());

    expect(message.type).toBe("changes");
    expect(message.flows?.[flowId]).toMatchObject({
      uncommitted: false,
      last: { sha: second, subject: "Make the tool step return one", files: [codeFile] },
    });
    expect(Date.parse(message.flows?.[flowId]?.last?.date ?? "")).not.toBeNaN();
  });

  it("sends, of the last commit, only the files whose change changed the Flow", async () => {
    const root = app();
    commitAll(root, "first");
    changeTheCode(root);
    fs.writeFileSync(path.join(root, "README.md"), "Another file\n");
    commitAll(root, "Change the tool step and the README");

    const message = await changesMessage(root, home());

    expect(message.flows?.[flowId]?.last?.files).toEqual([codeFile]);
  });

  it("says a Flow has changes not committed", async () => {
    const root = app();
    commitAll(root, "first");
    changeTheCode(root);

    const message = await changesMessage(root, home());

    expect(message.flows?.[flowId]?.uncommitted).toBe(true);
  });

  it("sends only what the page shows of each commit", async () => {
    const root = app();
    commitAll(root, "first");

    const message = await changesMessage(root, home());

    expect(Object.keys(message.flows?.[flowId]?.last ?? {}).sort()).toEqual(["date", "files", "sha", "subject"]);
  });

  it("sends only what git says of each Flow", async () => {
    const root = app();
    commitAll(root, "first");

    const message = await changesMessage(root, home());

    expect(Object.keys(message).sort()).toEqual(["flows", "newFlows", "recent", "type", "uncommitted"]);
  });

  it("sends the last commits, the newest first, each with the Flows it changed and the files that changed them", async () => {
    const root = app();
    const first = commitAll(root, "first");
    fs.writeFileSync(path.join(root, "README.md"), "Another file\n");
    const readme = commitAll(root, "Write a README");
    changeTheCode(root);
    fs.appendFileSync(path.join(root, "README.md"), "More\n");
    const code = commitAll(root, "Make the tool step return one");

    const { recent } = await changesMessage(root, home());

    expect(recent.map((commit) => commit.sha)).toEqual([code, readme, first]);
    expect(recent[0]).toMatchObject({ subject: "Make the tool step return one", flows: { [flowId]: [codeFile] } });
    expect(Object.keys(recent[0]!).sort()).toEqual(["date", "flows", "sha", "subject"]);
    expect(recent[1]!.flows).toEqual({});
  });

  it("sends, of each Flow with changes not committed, the files that changed it and its Parts that point into them", async () => {
    const root = app();
    commitAll(root, "first");
    changeTheCode(root);

    const { uncommitted } = await changesMessage(root, home());

    expect(uncommitted).toEqual({ [flowId]: [{ file: codeFile, parts: ["tool-approval"] }] });
  });

  it("sends no Flow with changes not committed when the code is as committed", async () => {
    const root = app();
    commitAll(root, "first");

    expect((await changesMessage(root, home())).uncommitted).toEqual({});
  });

  it("sends the Flows whose files git sees as new: not tracked yet, or added and not committed", async () => {
    const root = app();
    commitAll(root, "first");
    writeAFlow(root, "deny-a-tool-call");
    writeAFlow(root, "retry-a-tool-call");
    git(root, "add", "knowledge-base/flows/retry-a-tool-call.yaml");

    const message = await changesMessage(root, home());

    expect(message.newFlows.sort()).toEqual(["deny-a-tool-call", "retry-a-tool-call"]);
  });

  it("sends a Flow as new no more once its file is committed, even when it changes again", async () => {
    const root = app();
    writeAFlow(root, "deny-a-tool-call");
    commitAll(root, "first");
    fs.appendFileSync(path.join(root, "knowledge-base/flows/deny-a-tool-call.yaml"), "\n");

    expect((await changesMessage(root, home())).newFlows).toEqual([]);
  });

  it("sends every Flow as new in a git repo with no commit yet", async () => {
    const root = app();
    git(root, "init", "--quiet");

    expect((await changesMessage(root, home())).newFlows).toEqual([flowId]);
  });

  it("sends only the Flow files as new, not the other files of the knowledge base", async () => {
    const root = app();
    commitAll(root, "first");
    fs.writeFileSync(path.join(root, "knowledge-base/parts/box.yaml"), "name: Box\n");
    fs.writeFileSync(path.join(root, "knowledge-base/flows/notes.md"), "Not a Flow\n");

    expect((await changesMessage(root, home())).newFlows).toEqual([]);
  });

  it("finds the new Flows of an app in a folder of its git repo", async () => {
    const repo = hostRepo({});
    const root = path.join(repo, "apps/pantry");
    for (const [file, content] of Object.entries(knowledgeBase(`${codeFile}#ToolStep`, "screen"))) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), content);
    }
    commitAll(repo, "first");
    writeAFlow(root, "deny-a-tool-call");
    git(repo, "add", "--all");

    expect((await changesMessage(root, home())).newFlows).toEqual(["deny-a-tool-call"]);
  });

  it("sends no change and no new Flow outside a git repo", async () => {
    const message = await changesMessage(app(), home());
    expect(message.flows?.[flowId] ?? { uncommitted: false }).toEqual({ uncommitted: false });
    expect(message.newFlows).toEqual([]);
  });

  it("sends no changes with no folder open", async () => {
    expect(await changesMessage(undefined, home())).toEqual({ type: "changes", flows: null, newFlows: [], recent: [], uncommitted: {} });
  });
});
