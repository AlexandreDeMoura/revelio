import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readFlags } from "./flags.js";
import { knowledgeBaseReader, readKnowledgeBase } from "./read-knowledge-base.js";
import { flag, flowWith, twoContexts } from "./testing/flags.js";
import { flow, hostRepo, knowledgeBase } from "./testing/host-repo.js";

const flowFile = "knowledge-base/flows/approve-a-tool-call.yaml";
const otherFile = "knowledge-base/flows/start-a-thread.yaml";

const files = (changes: Record<string, string>) => ({ ...knowledgeBase("web/src/tool-step.tsx", "screen"), ...changes });
function read(changes: Record<string, string>) {
  const { knowledgeBase, problems } = readKnowledgeBase(hostRepo(files(changes)));
  return { knowledgeBase, problems, ...readFlags(knowledgeBase) };
}
const other = { ...flag, id: "other", title: "The thread opens twice" };

describe("reading Flags", () => {
  test("finds none in a Flow without flags, which reads as before", () => {
    const { knowledgeBase, readable, hidden } = read({});

    expect(knowledgeBase.flows["approve-a-tool-call"]).not.toHaveProperty("flags");
    expect({ readable, hidden }).toEqual({ readable: [], hidden: [] });
  });

  test.each([
    ["an empty list", "flags: []\n"],
    ["nothing", "flags:\n"],
  ])("accepts %s", (_what, yaml) => {
    expect(read({ [flowFile]: flow + yaml })).toMatchObject({ readable: [], hidden: [], problems: [] });
  });

  test("reads a Flag whole, with the Flow it is on", () => {
    const { readable, hidden, problems } = read({ [flowFile]: flowWith(flag) });

    expect(readable).toEqual([{ flow: "approve-a-tool-call", flag, missing: [] }]);
    expect({ hidden, problems }).toEqual({ hidden: [], problems: [] });
  });

  test("reads a Two-context case, and a Flag about the whole Flow", () => {
    const { at: _, ...whole } = flag;
    const two = { ...whole, two_contexts: twoContexts };

    expect(read({ [flowFile]: flowWith(two) }).readable.map((read) => read.flag)).toEqual([two]);
  });

  test("reads the severity the mapper expects, and refuses one that is not low, medium or high", () => {
    const rated = { ...flag, severity: "low" };
    expect(read({ [flowFile]: flowWith(rated) }).readable.map((read) => read.flag)).toEqual([rated]);

    const { readable, hidden } = read({ [flowFile]: flowWith({ ...flag, severity: "urgent" }) });
    expect(readable).toEqual([]);
    expect(hidden).toEqual([
      { flow: "approve-a-tool-call", flag: 'Flag "The tool runs at once"', id: flag.id, wrong: ["has a `severity` that is not low, medium or high"] },
    ]);
  });

  test("resolves a Step of a Variant and a Step of another Flow", () => {
    const crossing = {
      ...flag,
      at: { variant: "deny", step: "decide" },
      evidence: [
        { variant: "deny", step: "decide", field: "does" },
        { flow: "start-a-thread", step: "ask", field: "sees" },
        { flow: "start-a-thread", variant: "deny", step: "decide", field: "system" },
      ],
    };

    const { readable, hidden } = read({ [flowFile]: flowWith(crossing), [otherFile]: flow });

    expect(readable).toEqual([{ flow: "approve-a-tool-call", flag: crossing, missing: [] }]);
    expect(hidden).toEqual([]);
  });

  // The Steps a Variant shares with the main path are the main path's.
  test("does not find in a Variant a Step it shares with the main path", () => {
    const { readable } = read({
      [flowFile]: flowWith({ ...flag, evidence: [...flag.evidence, { variant: "deny", step: "ask", field: "sees" }] }),
    });

    expect(readable.map(({ missing }) => missing)).toEqual([['the Step "ask" of Variant "deny"']]);
  });

  test("names each reference that no longer resolves, once, when the Flag is still readable", () => {
    const { readable, hidden } = read({
      [flowFile]: flowWith({
        ...flag,
        evidence: [
          { step: "decide", field: "does" },
          { step: "decide", field: "sees" },
          { step: "answer", field: "sees" },
          { step: "answer", field: "does" },
          { variant: "refuse", step: "decide", field: "does" },
          { flow: "stop-a-tool", step: "decide", field: "does" },
          { part: "run-queue" },
          { part: "constructor" },
        ],
      }),
    });

    expect(readable.map(({ missing }) => missing)).toEqual([
      [
        '`sees` of the Step "decide" of the main path',
        'the Step "answer" of the main path',
        'the Variant "refuse"',
        'the Flow "stop-a-tool"',
        'the Part "run-queue"',
        'the Part "constructor"',
      ],
    ]);
    expect(hidden).toEqual([]);
  });

  test.each([
    ["its source Step is gone", { at: { step: "answer" } }, 'the Step "answer" of the main path'],
    [
      "nothing it quotes is left",
      { evidence: [{ step: "answer", field: "sees" }, { part: "tool-approval" }] },
      'the Step "answer" of the main path',
    ],
  ])("hides a Flag when %s, and names it", (_why, change, missing) => {
    const { readable, hidden } = read({ [flowFile]: flowWith({ ...flag, ...change }, other) });

    expect(readable.map((read) => read.flag.id)).toEqual(["other"]);
    expect(hidden).toEqual([
      { flow: "approve-a-tool-call", flag: 'Flag "The tool runs at once"', id: flag.id, wrong: [`names ${missing}, which is not there`] },
    ]);
  });

  test("leaves the Flow and the other Flags readable when one is malformed", () => {
    const { walkthrough: _, ...malformed } = flag;

    const { knowledgeBase, problems, readable, hidden } = read({ [flowFile]: flowWith(malformed, "a note", other) });

    expect(knowledgeBase.flows["approve-a-tool-call"]?.paths).toHaveLength(2);
    expect(problems).toEqual([]);
    expect(readable.map((read) => read.flag.id)).toEqual(["other"]);
    expect(hidden).toEqual([
      { flow: "approve-a-tool-call", flag: 'Flag "The tool runs at once"', id: flag.id, wrong: ["is missing `walkthrough`"] },
      { flow: "approve-a-tool-call", flag: "Flag 2", wrong: ["has no fields"] },
    ]);
  });

  test("leaves the Flow readable when `flags` is not a list", () => {
    const { knowledgeBase, problems, hidden } = read({ [flowFile]: `${flow}flags: The tool runs at once.\n` });

    expect(knowledgeBase.flows["approve-a-tool-call"]?.name).toBe("Approve a tool call");
    expect(problems).toEqual([]);
    expect(hidden).toEqual([{ flow: "approve-a-tool-call", flag: "`flags`", wrong: ["is not a list"] }]);
  });

  test("does not take a field of the file for the unreadable Flags it found", () => {
    expect(read({ [flowFile]: `${flow}unreadableFlags: 3\n` })).toMatchObject({ readable: [], hidden: [], problems: [] });
  });

  test("leaves the Flow readable when a Flag refers to itself", () => {
    const { knowledgeBase, problems } = read({ [flowFile]: `${flow}flags:\n  - &loop\n    id: loop\n    why: *loop\n` });

    expect(knowledgeBase.flows["approve-a-tool-call"]?.name).toBe("Approve a tool call");
    expect(problems).toEqual([]);
  });

  // The Casebook knows a Case by its Flag's id: a Ruling on one would be taken for a Ruling on the other.
  test("hides Flags that share an id, in one Flow or two", () => {
    const { readable, hidden } = read({
      [flowFile]: flowWith(flag, other),
      [otherFile]: flowWith({ ...flag, title: "A copy" }),
    });

    expect(readable.map((read) => read.flag.id)).toEqual(["other"]);
    expect(hidden.map(({ flow, flag, wrong }) => [flow, flag, wrong])).toEqual([
      ["approve-a-tool-call", 'Flag "The tool runs at once"', [`has the id "${flag.id}", which another Flag has`]],
      ["start-a-thread", 'Flag "A copy"', [`has the id "${flag.id}", which another Flag has`]],
    ]);
  });

  test("keeps a Flow's Flags while its file cannot be read, and checks their references again", () => {
    const root = hostRepo(files({ [flowFile]: flowWith({ ...flag, evidence: [...flag.evidence, { part: "run-queue" }] }) }));
    const readApp = knowledgeBaseReader();
    readApp(root);
    fs.writeFileSync(path.join(root, flowFile), "name: [unclosed");
    const part = path.join(root, "knowledge-base/parts");
    fs.copyFileSync(path.join(part, "tool-approval.yaml"), path.join(part, "run-queue.yaml"));

    expect(readFlags(readApp(root).knowledgeBase).readable).toMatchObject([{ flag: { id: flag.id }, missing: [] }]);
  });
});
