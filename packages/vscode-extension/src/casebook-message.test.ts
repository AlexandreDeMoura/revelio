import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { casebookFile } from "../../../src/casebook.js";
import { caseEntry } from "../../../src/testing/cases.js";
import { flag, flowWith } from "../../../src/testing/flags.js";
import { commitAll, hostRepo, knowledgeBase } from "../../../src/testing/host-repo.js";
import { casebookMessage, changeCase } from "../../../src/view/casebook-message.js";

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), "revelio-home-"));
const flowFile = "knowledge-base/flows/approve-a-tool-call.yaml";
const app = () => hostRepo({ ...knowledgeBase("web/src/tool-step.tsx#ToolStep", "screen"), [flowFile]: flowWith(flag) });
const ruled = { ...caseEntry, ruling: { kind: "intended" as const } };

describe("the Casebook", () => {
  it("has nowhere to be kept outside a git repo, in one with no commit, or with no folder open", () => {
    const root = app();
    expect(casebookMessage(undefined, home()).state).toEqual({ kind: "nowhere" });
    expect(casebookMessage(root, home()).state).toEqual({ kind: "nowhere" });
    expect(changeCase(root, home(), { type: "judgeCase", flag: flag.id, entry: ruled, was: null })).toMatch(/at least one commit/);
  });

  it("keeps a Ruling, gives it back, and undoes it", () => {
    const root = app();
    commitAll(root, "first");
    const builder = home();
    expect(casebookMessage(root, builder).state).toEqual({ kind: "kept", cases: {} });

    expect(changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: ruled, was: null })).toBeUndefined();
    expect(casebookMessage(root, builder).state).toEqual({ kind: "kept", cases: { [flag.id]: ruled } });

    expect(changeCase(root, builder, { type: "undoCase", flag: flag.id, to: null, was: ruled.date })).toBeUndefined();
    expect(casebookMessage(root, builder).state).toEqual({ kind: "kept", cases: {} });
  });

  it("takes no new Ruling on a Case that left the Knowledge base, and keeps its snapshot", () => {
    const root = app();
    commitAll(root, "first");
    const builder = home();
    changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: ruled, was: null });
    fs.writeFileSync(path.join(root, flowFile), flowWith());

    const again = { ...ruled, date: "2026-12-02T00:00:00.000Z" };
    expect(changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: again, was: ruled.date })).toMatch(/no longer/);
    expect(casebookMessage(root, builder).state).toEqual({ kind: "kept", cases: { [flag.id]: ruled } });
  });

  it("refuses a Ruling on a Case judged in another window meanwhile", () => {
    const root = app();
    commitAll(root, "first");
    const builder = home();
    changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: ruled, was: null });
    expect(changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: caseEntry, was: null })).toMatch(/another window/);
  });

  // The agent may remove the Flag before the Builder closes the pop-up.
  it("keeps the follow-up of a Ruling, and nothing else of the message, even once its Flag is gone", () => {
    const root = app();
    commitAll(root, "first");
    const builder = home();
    changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: ruled, was: null });
    fs.writeFileSync(path.join(root, flowFile), flowWith());

    const followUp = { date: "2026-12-01T10:00:00.000Z", prompt: "Plan it.", handedTo: "claudeExt" as const };
    expect(changeCase(root, builder, { type: "followUpCase", flag: flag.id, followUp, was: ruled.date })).toBeUndefined();
    expect(casebookMessage(root, builder).state).toEqual({ kind: "kept", cases: { [flag.id]: { ...ruled, followUp } } });
  });

  it("refuses the follow-up of a Ruling changed or taken back in another window", () => {
    const root = app();
    commitAll(root, "first");
    const builder = home();
    const followUp = { date: "2026-12-01T10:00:00.000Z", prompt: "Plan it." };
    for (const id of [flag.id, "constructor"])
      expect(changeCase(root, builder, { type: "followUpCase", flag: id, followUp, was: ruled.date })).toMatch(/another window/);
    changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: ruled, was: null });
    changeCase(root, builder, { type: "followUpCase", flag: flag.id, followUp, was: ruled.date });
    expect(changeCase(root, builder, { type: "followUpCase", flag: flag.id, followUp, was: ruled.date })).toMatch(/another window/);
    expect(changeCase(root, builder, { type: "undoCase", flag: flag.id, to: null, was: ruled.date })).toMatch(/another window/);
  });

  it("names the file it cannot read, and leaves it as it is", () => {
    const root = app();
    commitAll(root, "first");
    const builder = home();
    const file = casebookFile(root, builder)!;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{");

    expect(casebookMessage(root, builder).state).toEqual({ kind: "unreadable", file, detail: expect.any(String) });
    expect(() => changeCase(root, builder, { type: "judgeCase", flag: flag.id, entry: ruled, was: null })).toThrow();
    expect(fs.readFileSync(file, "utf8")).toBe("{");
  });
});
