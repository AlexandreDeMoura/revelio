import { describe, expect, it } from "vitest";
import type { Case, Ruling } from "../../../../src/case.js";
import { aCase } from "../../../../src/testing/cases.js";
import { addition, followUpPrompt } from "./to-follow-up";

const two: NonNullable<Case["two_contexts"]> = {
  behavior: "The tool runs at once.",
  a: { title: "A search", text: "The agent looks a word up." },
  b: { title: "A payment", text: "The agent pays an invoice." },
  conditions: [],
};
const bug: Ruling = { kind: "bug", severity: "high" };
const split: Ruling = { kind: "split", a: "fine", b: "defect", condition: " the tool spends money. " };
const prompt = (ruling: Ruling, seen: Partial<Case> = {}, judged?: Case["two_contexts"]) =>
  followUpPrompt({ app: "pantry", id: "flag-1", seen: { ...aCase, ...seen }, ruling, judged });

describe("the prompt of a Bug", () => {
  it("asks for a fix plan from what the Builder judged and what the Knowledge base says", () => {
    expect(prompt(bug)).toBe(`Prepare a fix plan. Don’t change the code yet.

In pantry, the Flow "Approve a tool call", Step "decide", has a behaviour I ruled a Bug, of high severity.

How you get there:
1. Ask the agent to run a tool that needs approval.
2. Click Approve.
Then: The tool runs without a way to stop it.

What it should do instead: Let the Member stop the tool for a few seconds.

What the Knowledge base says:
- Approve a tool call › decide, does: "Clicks Approve." (The click.)
- Part "Tool approval": web/src/tool-step.tsx#ToolStep

Plan what to change, how to test it, and how to update the Flow once it’s fixed. Its Flag flag-1 goes away with the fix.`);
  });

  it("says a defect in two situations is one in both", () => {
    expect(prompt(bug, {}, two)).toContain(`The tool runs at once. It’s a defect in both situations:
- A search. The agent looks a word up.
- A payment. The agent pays an invoice.

What it should do instead`);
  });

  it("names the Variant, and no Step for a Flag about the whole Flow", () => {
    const source = { flow: "f", flowName: "Approve a tool call" };
    expect(prompt(bug, { source: { ...source, variant: "deny", variantName: "The Member denies", step: "deny" } }))
      .toContain('the Flow "Approve a tool call", the Variant "The Member denies", Step "deny", has');
    expect(prompt(bug, { source })).toContain('the Flow "Approve a tool call" has a behaviour');
  });

  it("never gives the mapper’s reason", () => {
    for (const ruling of [bug, { kind: "intended" } as const, split]) expect(prompt(ruling, {}, two)).not.toContain(aCase.why);
  });
});

describe("the prompt of an Intended Ruling", () => {
  it("asks to record the behaviour and its reason, and to remove the Flag", () => {
    expect(prompt({ kind: "intended" })).toBe(`Record an intended behaviour in the Knowledge base. Change only the Flow, not the code.

In the Flow "Approve a tool call", Step "decide", add to the field where it fits best:
"Approve runs the tool immediately, on purpose, so the agent does not wait."

I ruled it Intended: it does this on purpose. How you get there:
1. Ask the agent to run a tool that needs approval.
2. Click Approve.
Then: The tool runs without a way to stop it.

Keep the rest of the Step as it is. The decision is made, so remove the Flag flag-1 from the Flow. Run npx revelio-ai check after the edit.`);
  });

  it("leaves the Step to the agent for a Flag about the whole Flow", () => {
    expect(prompt({ kind: "intended" }, { source: { flow: "f", flowName: "F" } }))
      .toContain('In the Flow "F", find the Step where the Actor first meets it, and add to the field where it fits best:');
  });

  it("says it is on purpose in both situations", () => {
    expect(prompt({ kind: "intended" }, {}, two)).toContain("It’s on purpose in both situations:\n- A search. The agent looks a word up.");
  });
});

describe("the prompt of a split", () => {
  it("asks to record the condition with both situations, and to keep the Flag", () => {
    expect(prompt(split, {}, two)).toBe(`Record a condition in the Knowledge base. Change only the Flow, not the code.

In the Flow "Approve a tool call", Step "decide", the behaviour: The tool runs at once.

How you get there:
1. Ask the agent to run a tool that needs approval.
2. Click Approve.
Then: The tool runs without a way to stop it.

I judged it in two situations:
- A search: fine here. The agent looks a word up.
- A payment: a defect here. The agent pays an invoice.

It’s a defect when the tool spends money. Otherwise it’s on purpose.

Add to the field where it fits best, in one or two sentences, that it is on purpose and why, when it’s a defect, and both situations. The mapper’s draft, without the condition:
"Approve runs the tool immediately, on purpose, so the agent does not wait."

Keep the rest of the Step as it is, and keep the Flag flag-1: the defect is still there. Run npx revelio-ai check after the edit.`);
  });

  it("still reads when the Casebook has no situations", () => {
    expect(prompt(split)).toContain('Step "decide", the behaviour: The tool runs without a way to stop it.');
    expect(prompt(split)).not.toContain("two situations");
  });
});

it("gives no prompt to reproduce", () => {
  expect(prompt({ kind: "repro" })).toBeUndefined();
});

describe("the addition", () => {
  it("is the sentence to record, and where", () => {
    expect(addition(aCase, { kind: "intended" })).toEqual({
      where: "Approve a tool call › Step decide",
      text: "Approve runs the tool immediately, on purpose, so the agent does not wait.",
    });
  });

  it("is the condition of a split, whichever situation is the defect", () => {
    expect(addition(aCase, split, two)?.text).toBe("It’s a defect when the tool spends money: fine in “A search”, a defect in “A payment”.");
    expect(addition(aCase, { ...split, a: "defect", b: "fine" }, two)?.text).toBe("It’s a defect when the tool spends money: fine in “A payment”, a defect in “A search”.");
    expect(addition(aCase, split)?.text).toBe("It’s a defect when the tool spends money.");
  });

  it("names the Variant, and only the Flow for a Flag about all of it", () => {
    const source = { flow: "f", flowName: "F" };
    expect(addition({ ...aCase, source: { ...source, variant: "v", variantName: "V", step: "s" } }, { kind: "intended" })?.where).toBe("F › V › Step s");
    expect(addition({ ...aCase, source }, { kind: "intended" })?.where).toBe("F");
  });

  it("is not there for a Bug, nor to reproduce", () => {
    expect(addition(aCase, bug)).toBeUndefined();
    expect(addition(aCase, { kind: "repro" })).toBeUndefined();
  });
});
