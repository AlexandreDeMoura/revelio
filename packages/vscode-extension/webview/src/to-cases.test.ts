import { describe, expect, it } from "vitest";
import type { Casebook } from "../../../../src/case.js";
import type { Flag, KnowledgeBase } from "../../../../src/knowledge-base.js";
import { aCase } from "../../../../src/testing/cases.js";
import { currency, currentCases, day, moment, newCases, rulingLabel, takeSection, type CurrentCase } from "./to-cases";

const qa = { setup: [], steps: [] };
const aFlag = (id: string, more: Partial<Flag> = {}): Flag => ({
  id, title: `Title ${id}`, mapped_at: "2026-11-30", at: { step: "one" },
  walkthrough: { steps: ["First.", "Second."], moment: "Then." },
  why: "Because.", evidence: [{ step: "one", field: "sees" }],
  drafts: { expected: "E.", intended: "I.", repro: { steps: ["R."], observe: "O." } },
  ...more,
});
const flow = (name: string, area: string, flags: Flag[] = []) => ({
  name, area, actor: "cook", goal: "G.", trigger: "T.", flags,
  paths: [
    { id: "main", name: "Main path", outcome: "O.", qa, steps: [{ id: "one", does: "Does it.", sees: `Sees ${name}.` }, { id: "two", sees: "Later." }] },
    { id: "refused", name: "It is refused", outcome: "O.", qa, divergesAt: 1, steps: [{ id: "one", sees: "Shared.", shared: true as const }, { id: "no", sees: "A refusal." }] },
  ],
});
const kb = (flows: KnowledgeBase["flows"]): KnowledgeBase => ({
  repo: { name: "pantry", root: "/pantry" }, actors: {},
  areas: { list: { name: "List", is: "L." }, shop: { name: "Shop", is: "S." } },
  flows, parts: { box: { name: "Box", is: "Reads it.", anchors: [{ label: "The box", at: "a.ts#Box", side: "screen" }] } },
});

describe("currentCases", () => {
  it("orders Cases as the Overview orders Flows, then as the file orders Flags", () => {
    const { cases } = currentCases(kb({ a: flow("A", "shop", [aFlag("a1")]), b: flow("B", "list", [aFlag("b1"), aFlag("b2")]) }));
    expect(cases.map(({ id }) => id)).toEqual(["b1", "b2", "a1"]);
  });

  it("holds the severity the mapper expects, when the Flag has one", () => {
    const { cases } = currentCases(kb({ a: flow("A", "list", [aFlag("rated", { severity: "high" }), aFlag("unrated")]) }));
    expect(cases[0]!.seen.severity).toBe("high");
    expect(cases[1]!.seen).not.toHaveProperty("severity");
  });

  it("holds the names and the quotes of what the Flag cites, in this Flow, its Variants and others", () => {
    const { cases } = currentCases(kb({
      a: flow("A", "list", [aFlag("x", {
        at: { variant: "refused", step: "no" },
        evidence: [
          { variant: "refused", step: "no", field: "sees", note: "N." },
          { flow: "b", step: "one", field: "sees" },
          { step: "two", field: "does" },
          { part: "box", note: "P." },
          { part: "gone" },
        ],
      })]),
      b: flow("B", "list"),
    }));
    expect(cases[0]!.seen).toMatchObject({
      source: { flow: "a", flowName: "A", variant: "refused", variantName: "It is refused", step: "no" },
      quotes: [
        { flow: "a", variantName: "It is refused", step: "no", field: "sees", quote: "A refusal.", note: "N." },
        { flow: "b", flowName: "B", step: "one", quote: "Sees B." },
      ],
      parts: [{ id: "box", name: "Box", note: "P." }],
      missing: ['`does` of the Step "two" of the main path', 'the Part "gone"'],
    });
  });

  it("names the Flag that gives no Case, and its file, beside those that do", () => {
    const { cases, unreadable } = currentCases(kb({
      a: { ...flow("A", "list", [aFlag("good"), aFlag("lost", { at: { step: "gone" } })]), unreadableFlags: [{ flag: 'Flag "Bad"', wrong: ["is missing `walkthrough.moment`"] }] },
    }));
    expect(cases.map(({ id }) => id)).toEqual(["good"]);
    expect(unreadable).toEqual([
      { flow: "a", id: undefined, file: "knowledge-base/flows/a.yaml", detail: 'Flag "Bad" is missing `walkthrough.moment`.' },
      { flow: "a", id: "lost", file: "knowledge-base/flows/a.yaml", detail: 'Flag "Title lost" names the Step "gone" of the main path, which is not there.' },
    ]);
  });
});

const one = (id: string, two = false): CurrentCase => ({
  id,
  seen: { ...aCase, ...(two && { two_contexts: { behavior: "B.", a: { title: "A", text: "A." }, b: { title: "B", text: "B." }, conditions: ["c"] } }) },
});

describe("a Section", () => {
  it("takes up to three new Cases", () => {
    expect(takeSection(["a", "b", "c", "d"].map((id) => one(id))).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("makes a second Two-context case wait for the next one", () => {
    const fresh = [one("a", true), one("b", true), one("c"), one("d")];
    expect(takeSection(fresh).map(({ id }) => id)).toEqual(["a", "c", "d"]);
    expect(takeSection([one("a", true), one("b", true)]).map(({ id }) => id)).toEqual(["a"]);
  });

  it("puts the new Cases the mapper expects to be high first and low last, each in the order of the Overview", () => {
    const rated = (id: string, severity?: "low" | "medium" | "high"): CurrentCase => ({ id, seen: { ...aCase, ...(severity && { severity }) } });
    const fresh = newCases([rated("l1", "low"), rated("m1", "medium"), rated("none"), rated("h1", "high"), rated("l2", "low"), rated("h2", "high")], {});
    expect(fresh.map(({ id }) => id)).toEqual(["h1", "h2", "m1", "none", "l1", "l2"]);
  });

  // A regression has a fresh id, so it is new even when the Case it repeats was ruled.
  it("leaves out the Cases the Casebook holds, by id alone", () => {
    const casebook: Casebook = { a: { seen: aCase, date: "2026-12-01T00:00:00Z", ruling: { kind: "intended" } }, b: { seen: aCase, date: "2026-12-01T00:00:00Z" } };
    expect(newCases([one("a"), one("b"), one("regression"), one("constructor")], casebook).map(({ id }) => id)).toEqual(["regression", "constructor"]);
  });
});

describe("currency", () => {
  const file = "knowledge-base/flows/approve-a-tool-call.yaml";
  it("tells a Case that left the knowledge base from one whose Flag cannot be read now", () => {
    expect(currency("x", aCase, [one("x")], [])).toBe("current");
    expect(currency("x", aCase, [one("y")], [])).toBe("gone");
    expect(currency("x", aCase, [], [{ file, detail: "", id: "other" }])).toBe("gone");
    expect(currency("x", aCase, [], [{ file, detail: "", id: "x" }])).toBe("unreadable");
    expect(currency("x", aCase, [], [{ file, detail: "" }])).toBe("unreadable");
  });
});

describe("the words", () => {
  it("label each Ruling", () => {
    expect([
      rulingLabel({ kind: "bug", severity: "high" }), rulingLabel({ kind: "intended" }), rulingLabel({ kind: "repro" }),
      rulingLabel({ kind: "split", a: "fine", b: "defect", condition: "it is late" }),
    ]).toEqual(["Bug · High", "Intended", "Need reproduction", "Split · a defect when it is late"]);
  });

  it("say when, in the Builder's own days", () => {
    const now = new Date(2026, 11, 1, 9).getTime();
    expect(day("2026-12-01", now)).toBe("today");
    expect(day("2026-11-30", now)).toBe("30 Nov");
    expect(day("2025-11-30", now)).toBe("30 Nov 2025");
    expect(moment(new Date(now - 1000).toISOString(), now)).toBe("just now");
    expect(moment(new Date(now - 3_600_000).toISOString(), now)).toBe("today");
  });
});
