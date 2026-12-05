// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Casebook, CasebookEntry, CasebookState } from "../../../../src/case.js";
import type { Flag } from "../../../../src/knowledge-base.js";
import { aCase } from "../../../../src/testing/cases.js";
import type { ExtensionMessage, KnowledgeBase, WebviewMessage } from "../../src/messages";
import { App } from "./app";
import type { Host, Page } from "./host";
import { installDialog } from "./testing/dialog";

beforeAll(installDialog);
afterEach(cleanup);

const qa = { setup: [], steps: [] };
const aFlag = (id: string, more: Partial<Flag> = {}): Flag => ({
  id, at: { step: "one" }, title: `Case ${id}`, mapped_at: "2026-11-30",
  walkthrough: { steps: [`Start ${id}.`, "Go on."], moment: `The moment of ${id}.` },
  why: `The reason of ${id}.`, evidence: [{ step: "one", field: "sees" }, { part: "box" }],
  drafts: { expected: "E.", intended: "I.", repro: { steps: ["R."], observe: "O." } },
  ...more,
});
const two = {
  behavior: "The list is cleared.",
  a: { title: "A quick list", text: "Two items." },
  b: { title: "A long list", text: "Two hundred items." },
  conditions: ["the list is long.", "the list is shared"],
};
const twoFlag = aFlag("two", { two_contexts: two });
const kb = (flags: Flag[], more: object = {}): KnowledgeBase => ({
  repo: { name: "pantry", root: "/apps/pantry" },
  actors: {},
  areas: { list: { name: "Grocery list", is: "The list." } },
  flows: {
    "clear-the-list": {
      name: "Clear the list", area: "list", actor: "cook", goal: "G.", trigger: "T.",
      paths: [{ id: "main", name: "Main path", outcome: "O.", qa, steps: [{ id: "one", sees: "The list is empty." }] }],
      flags, ...more,
    },
  },
  parts: { box: { name: "List box", is: "Clears it.", anchors: [{ label: "The button", at: "src/list.ts#clear", side: "screen" }] } },
});

// Stands in for the extension, and keeps the Casebook as it does.
function open(knowledgeBase: KnowledgeBase, { saved = { name: "cases" } as Page, casebook = { kind: "kept", cases: {} } as CasebookState, view }: { saved?: Page; casebook?: CasebookState; view?: Host["view"] } = {}) {
  const sent: WebviewMessage[] = [];
  const listeners = new Set<(message: ExtensionMessage) => void>();
  const kept = { page: saved };
  const host: Host = {
    ...(view && { view }),
    post: (message) => void sent.push(message),
    savedPage: () => kept.page,
    savePage: (page) => (kept.page = page),
    onMessage: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const send = (message: ExtensionMessage) => act(() => listeners.forEach((listener) => listener(message)));
  render(<App host={host} />);
  send({ type: "knowledgeBase", knowledgeBase });
  send({ type: "casebook", state: casebook });
  const judged = () => sent.filter((message) => message.type === "judgeCase" || message.type === "undoCase");
  return { sent, send, kept, judged };
}
const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(document.activeElement ?? document.body, { key }));
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const shows = (text: string | RegExp) => screen.queryByText(text) !== null;
const yesterday = new Date(Date.now() - 86_400_000).toISOString();
const entry = (more: Partial<CasebookEntry> = {}): CasebookEntry => ({ seen: { ...aCase, title: "Saved title" }, date: yesterday, ...more });
const bug = { kind: "bug", severity: "low" } as const;

describe("the Overview", () => {
  const band = () => within(screen.getByRole("region", { name: "Bug or Feature?" }));
  const overview: Page = { name: "overview" };

  it.each([
    [1, "1 new Case waits for your judgment: is this what your app should do?", "Judge it"],
    [3, "3 new Cases wait for your judgment: is this what your app should do?", "Judge them"],
    [4, "4 new Cases wait for your judgment: is this what your app should do?", "Start a Section"],
  ])("says %i new Cases wait, and opens a Section", (n, text, label) => {
    open(kb([..."abcd"].slice(0, n).map((id) => aFlag(id))), { saved: overview });
    expect(band().getByText(text)).toBeTruthy();
    fireEvent.click(band().getByRole("button", { name: label }));
    expect(heading()).toBe("Case a");
  });

  it("counts apart the new Cases the mapper expects to be low, and opens the others first", () => {
    open(kb([aFlag("a", { severity: "low" }), aFlag("b", { severity: "high" }), aFlag("c")]), { saved: overview });
    expect(band().getByText("2 new Cases wait for your judgment: is this what your app should do? 1 more, which the mapper expects to be low, comes last.")).toBeTruthy();
    fireEvent.click(band().getByRole("button", { name: "Judge them" }));
    expect(heading()).toBe("Case b");
  });

  it("does not press the Builder when every new Case is one the mapper expects to be low", () => {
    open(kb([aFlag("a", { severity: "low" }), aFlag("b", { severity: "low" })]), { saved: overview });
    expect(screen.getByRole("region", { name: "Bug or Feature?" }).className).not.toContain("waits");
    expect(band().getByText("2 new Cases wait, which the mapper expects to be low. Judge them when you have time.")).toBeTruthy();
    fireEvent.click(band().getByRole("button", { name: "Judge them" }));
    expect(heading()).toBe("Case a");
  });

  it("keeps the way to the Casebook when no Case is new", () => {
    open(kb([aFlag("a")]), { saved: overview, casebook: { kind: "kept", cases: { a: entry({ ruling: bug }), old: entry() } } });
    expect(band().getByText("No new Cases. Your Casebook holds 2 Cases, 1 of them Undecided.")).toBeTruthy();
    fireEvent.click(band().getByRole("button", { name: "Casebook (2)" }));
    expect(heading()).toBe("Casebook");
    press("Escape");
    expect(heading()).toBe("pantry");
  });

  it("says why it opens no Case with nowhere to keep a Ruling", () => {
    open(kb([aFlag("a")]), { saved: overview, casebook: { kind: "nowhere" } });
    expect(band().getByText(/needs a git repo with at least one commit/)).toBeTruthy();
    expect(band().queryByRole("button")).toBeNull();
  });

  it("opens a Case from the browser Overview and finds its Ruling in the Casebook", () => {
    open(kb([aFlag("a")]), { saved: overview, view: "browser" });
    fireEvent.click(band().getByRole("button", { name: "Judge it" }));
    expect(heading()).toBe("Case a");
    press("2", "b");
    expect(heading()).toBe("Casebook");
    expect(shows("Case a")).toBe(true);
  });

  it("still leads to the Casebook of an app with nothing mapped now", () => {
    open({ ...kb([]), areas: {}, flows: {} }, { saved: overview, casebook: { kind: "kept", cases: { old: entry({ ruling: bug }) } } });
    expect(screen.getByText("Nothing is mapped yet.")).toBeTruthy();
    expect(band().getByRole("button", { name: "Casebook (1)" })).toBeTruthy();
  });
});

describe("a Case", () => {
  it("opens on its Walkthrough, and shows the reason and the evidence only once it is ruled", () => {
    const { sent } = open(kb([aFlag("a")]));
    expect(shows("Start a.")).toBe(true);
    expect(shows("The moment of a.")).toBe(true);
    expect(shows("From the Flow “Clear the list”")).toBe(true);
    for (const text of ["The reason of a.", "“The list is empty.”", /Step one/, "List box"]) expect(shows(text)).toBe(false);

    press("2");

    expect(shows("The reason of a.")).toBe(true);
    expect(shows("“The list is empty.”")).toBe(true);
    click(/The Part behind it/);
    click("src/list.ts#clear");
    expect(sent).toContainEqual({ type: "openAnchor", at: "src/list.ts#clear" });
    click("Clear the list › one");
    expect(heading()).toBe("Clear the list");
  });

  it("tells the severity the mapper expects only once the Case is ruled", () => {
    open(kb([aFlag("a", { severity: "medium" })]));
    expect(shows(/the mapper expects it to be medium/)).toBe(false);
    press("2");
    expect(shows(/the mapper expects it to be medium/)).toBe(true);
  });

  it("keeps a whole snapshot with the Ruling", () => {
    const { judged } = open(kb([aFlag("a")]));
    press("3");
    expect(judged()).toEqual([{
      type: "judgeCase", flag: "a", was: null,
      entry: {
        date: expect.any(String), ruling: { kind: "repro" },
        seen: {
          title: "Case a", mapped_at: "2026-11-30", why: "The reason of a.", missing: [],
          walkthrough: { steps: ["Start a.", "Go on."], moment: "The moment of a." },
          drafts: { expected: "E.", intended: "I.", repro: { steps: ["R."], observe: "O." } },
          source: { flow: "clear-the-list", flowName: "Clear the list", step: "one" },
          quotes: [{ flow: "clear-the-list", flowName: "Clear the list", step: "one", field: "sees", quote: "The list is empty." }],
          parts: [{ id: "box", name: "List box", is: "Clears it.", anchors: [{ label: "The button", at: "src/list.ts#clear", side: "screen" }] }],
        },
      },
    }]);
  });

  it("asks how bad a Bug is, and Escape goes back with nothing ruled", () => {
    const { judged } = open(kb([aFlag("a")]));
    press("1");
    expect(shows("Bug · How bad?")).toBe(true);
    press("Escape");
    expect(shows("Is this what your app should do?")).toBe(true);
    expect(judged()).toEqual([]);
    press("1", "3");
    expect(judged()).toMatchObject([{ entry: { ruling: { kind: "bug", severity: "high" } } }]);
    expect(screen.getAllByText("Bug · High").length).toBeGreaterThan(0);
  });

  it("works with the pointer too", () => {
    const { judged } = open(kb([aFlag("a")]));
    click(/^Bug/);
    click(/Medium/);
    expect(judged()).toMatchObject([{ entry: { ruling: { kind: "bug", severity: "medium" } } }]);
  });

  it("moves the focus to what took the place of the question", () => {
    open(kb([aFlag("a"), aFlag("b")]));
    expect(document.activeElement?.textContent).toBe("Case a");
    press("1");
    expect(document.activeElement?.textContent).toBe("Bug · How bad?");
    press("1");
    expect(document.activeElement?.textContent).toBe("Ask an agent for a fix plan");
    press("n");
    expect(document.activeElement?.textContent).toBe("Case b");
  });

  it("leaves keys held down, with a modifier, or under a pop-up alone", () => {
    const { judged } = open(kb([aFlag("a")]));
    fireEvent.keyDown(document.body, { key: "2", repeat: true });
    fireEvent.keyDown(document.body, { key: "2", metaKey: true });
    click("Go to a Flow or Part");
    fireEvent.keyDown(document.body, { key: "2" });
    expect(judged()).toEqual([]);
  });

  it("names the references that were not found after the Ruling", () => {
    open(kb([aFlag("a", { evidence: [{ step: "one", field: "sees" }, { part: "gone" }] })]));
    expect(shows(/gone/)).toBe(false);
    press("2");
    expect(shows('Not found in the Knowledge base: the Part "gone".')).toBe(true);
  });

  it("shows the Ruling the Casebook holds when the extension refused this one", () => {
    const { send } = open(kb([aFlag("a")]));
    press("2");
    send({ type: "casebook", state: { kind: "kept", cases: {} } });
    expect(shows("The reason of a.")).toBe(false);
    expect(shows("Is this what your app should do?")).toBe(true);
  });
});

describe("a Section", () => {
  it("is played by keyboard to a place to stop, then the next one", () => {
    const { judged } = open(kb([..."abcd"].map((id) => aFlag(id))));
    expect(shows("Section 1 · Case 1 of 3")).toBe(true);
    press("2", "n");
    expect(shows("Section 1 · Case 2 of 3")).toBe(true);
    press("d");
    expect(shows("Section 1 · Case 3 of 3")).toBe(true);
    press("1", "1");
    expect(screen.getByRole("button", { name: /Close the Section/ })).toBeTruthy();
    press("n");

    expect(heading()).toBe("A good place to stop");
    expect(shows("You ruled 2 Cases, and 1 is left to decide later.")).toBe(true);
    expect(screen.getAllByRole("listitem").map((item) => item.lastElementChild?.textContent)).toEqual(["Intended", "Undecided", "Bug · Low"]);
    expect(shows("1 new Case waits for the next Section.")).toBe(true);
    press("n");
    expect(heading()).toBe("Case d");
    expect(shows("Section 2 · Case 1 of 1")).toBe(true);
    expect(judged().map((message) => message.flag)).toEqual(["a", "b", "c"]);
  });

  it("keeps the Cases it started with while others are written, and stays on its Case across pages", () => {
    const { send } = open(kb([aFlag("a"), aFlag("b")]));
    press("2", "n");
    send({ type: "knowledgeBase", knowledgeBase: kb([aFlag("new"), aFlag("a"), aFlag("b")]) });
    expect(heading()).toBe("Case b");
    click("Changes");
    click("Overview");
    click("Judge them");
    expect(heading()).toBe("Case b");
    press("2", "n");
    expect(shows("1 new Case waits for the next Section.")).toBe(true);
  });

  it("takes no Ruling on a Case that left the Knowledge base under way, and goes on", () => {
    const { send, judged } = open(kb([aFlag("a"), aFlag("b")]));
    send({ type: "knowledgeBase", knowledgeBase: kb([aFlag("b")]) });
    expect(heading()).toBe("Case a");
    expect(shows(/no longer in the current Knowledge base.*It can’t take a Ruling\./)).toBe(true);
    press("2");
    expect(judged()).toEqual([]);
    press("n");
    expect(heading()).toBe("Case b");
  });

  it("does not undo a Ruling on a Case that left the Knowledge base", () => {
    const { send, judged } = open(kb([aFlag("a")]));
    press("2");
    send({ type: "knowledgeBase", knowledgeBase: kb([]) });
    press("u");
    expect(judged()).toHaveLength(1);
    expect(shows("Can’t be ruled again")).toBe(true);
  });

  it("offers a regression as a new Case, beside the Case it repeats in the Casebook", () => {
    open(kb([aFlag("fresh-id")]), { casebook: { kind: "kept", cases: { "old-id": entry({ ruling: bug }) } } });
    expect(heading()).toBe("Case fresh-id");
    press("b");
    expect(shows("Saved title")).toBe(true);
    expect(shows(/no longer in the Knowledge base/)).toBe(true);
  });
});

describe("Undo", () => {
  it("makes a Case new again, and takes nothing back after a reload", () => {
    const { judged } = open(kb([aFlag("a")]));
    press("2", "u");
    expect(judged()[1]).toEqual({ type: "undoCase", flag: "a", to: null, was: (judged()[0] as { entry: CasebookEntry }).entry.date });
    expect(shows("Is this what your app should do?")).toBe(true);
    cleanup();

    const reloaded = open(kb([aFlag("a")]), { saved: { name: "case", flag: "a" }, casebook: { kind: "kept", cases: { a: entry({ ruling: bug }) } } });
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
    press("u");
    expect(reloaded.judged()).toEqual([]);
  });

  it("gives back the Undecided Case it was", () => {
    const aside = entry();
    const { judged } = open(kb([aFlag("a")]), { saved: { name: "case", flag: "a" }, casebook: { kind: "kept", cases: { a: aside } } });
    expect(shows(/^Undecided · since/)).toBe(true);
    press("2", "u");
    expect(judged()[1]).toMatchObject({ type: "undoCase", to: aside });
    expect(shows(/^Undecided · since/)).toBe(true);
  });

  it("is not offered once another window changed the Ruling", () => {
    const { send } = open(kb([aFlag("a")]));
    press("2");
    send({ type: "casebook", state: { kind: "kept", cases: { a: entry({ ruling: bug }) } } });
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Rule it again" })).toBeTruthy();
  });
});

describe("ruling again", () => {
  const ruled = entry({ ruling: bug });
  const openRuled = () => open(kb([aFlag("a")]), { saved: { name: "case", flag: "a" }, casebook: { kind: "kept", cases: { a: ruled } } });

  it("keeps the saved Ruling until the new one is complete, and Escape goes back to it", () => {
    const { judged } = openRuled();
    click("Rule it again");
    expect(shows(/You ruled it Bug · Low on .*\. Rule it again\./)).toBe(true);
    expect(shows("The reason of a.")).toBe(false);
    expect(screen.queryByRole("button", { name: /Decide later/ })).toBeNull();
    press("d", "1", "Escape", "Escape");
    expect(judged()).toEqual([]);
    expect(shows("The reason of a.")).toBe(true);
  });

  it("is undone back to the earlier Ruling", () => {
    const { judged } = openRuled();
    click("Rule it again");
    press("2");
    expect(judged()).toMatchObject([{ type: "judgeCase", was: ruled.date, entry: { ruling: { kind: "intended" } } }]);
    press("u");
    expect(judged()[1]).toMatchObject({ type: "undoCase", to: ruled });
    expect(screen.getByRole("status").textContent).toContain("Bug · Low");
  });
});

describe("a Two-context case", () => {
  it("rules Intended when it is fine in both", () => {
    const { judged } = open(kb([twoFlag]));
    expect(screen.queryByRole("button", { name: /Need reproduction/ })).toBeNull();
    press("1");
    press("Enter");
    expect(judged()).toEqual([]);
    press("3", "Enter");
    expect(judged()).toMatchObject([{ entry: { ruling: { kind: "intended" } } }]);
  });

  it("asks how bad it is when it is a defect in both", () => {
    const { judged } = open(kb([twoFlag]));
    press("2", "4", "Enter");
    expect(shows("Bug · How bad?")).toBe(true);
    press("2");
    expect(judged()).toMatchObject([{ entry: { ruling: { kind: "bug", severity: "medium" } } }]);
  });

  it("needs the condition of a split, and takes it from the field or a suggestion", () => {
    const { judged } = open(kb([twoFlag]));
    press("1", "4", "Enter");
    expect(judged()).toEqual([]);
    click("the list is long");
    const field = screen.getByRole<HTMLInputElement>("textbox");
    expect(field.value).toBe("the list is long");
    field.focus();
    // Keys are off in the field.
    press("d", "2", "b");
    expect(judged()).toEqual([]);
    fireEvent.change(field, { target: { value: " the list is full " } });
    press("Enter");
    expect(judged()).toMatchObject([{ entry: { ruling: { kind: "split", a: "fine", b: "defect", condition: "the list is full" } } }]);
    expect(screen.getAllByText("Split · a defect when the list is full").length).toBeGreaterThan(0);
  });

  it("confirms with Enter from a situation’s own button, and leaves Enter to the other controls", () => {
    const { judged } = open(kb([twoFlag]));
    press("1", "3");
    screen.getByRole("button", { name: /Casebook/ }).focus();
    press("Enter");
    expect(judged()).toEqual([]);
    screen.getAllByRole("button", { name: /Fine here/ })[0]!.focus();
    press("Enter");
    expect(judged()).toHaveLength(1);
  });

  it("takes a judgment back when it is chosen again", () => {
    open(kb([twoFlag]));
    press("1", "1");
    expect(screen.getAllByText("Not judged yet")).toHaveLength(2);
  });

  it("is put aside, and reopened from the Casebook with its two situations", () => {
    const { judged } = open(kb([twoFlag]));
    press("d");
    expect(judged()).toMatchObject([{ entry: { seen: { two_contexts: two } } }]);
    expect((judged()[0] as { entry: CasebookEntry }).entry.ruling).toBeUndefined();
    press("b");
    click(/Case two/);
    expect(shows("A quick list")).toBe(true);
    press("1", "4");
    expect(shows("A split.")).toBe(true);
  });
});

describe("the follow-up", () => {
  const field = () => screen.getByRole<HTMLTextAreaElement>("textbox");
  const followed = (sent: WebviewMessage[]) => sent.filter((message) => message.type === "followUpCase");
  const openCase = (kept: CasebookEntry, flags = [aFlag("a")]) =>
    open(kb(flags), { saved: { name: "case", flag: "a" }, casebook: { kind: "kept", cases: { a: kept } } });
  // Through the pop-up, to Claude Code in VS Code.
  const handOver = async (send: (message: ExtensionMessage) => void, sent: WebviewMessage[]) => {
    send({ type: "handoffTargets", unavailable: {}, last: null });
    click("Open Claude Code");
    const handed = sent.filter((message) => message.type === "handOff").at(-1);
    send({ type: "handedOff", outcome: { opened: true, copied: true, app: "~/pantry" } });
    await act(async () => click("Done"));
    return handed;
  };

  it("of a Bug is a fix-plan prompt, before what the Knowledge base says", () => {
    open(kb([aFlag("a")]));
    expect(screen.queryByRole("textbox")).toBeNull();
    press("1", "3");
    expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
      "How you get there", "Ask an agent for a fix plan", "What the Knowledge base says",
    ]);
    expect(field().value).toContain("of high severity.\n\nHow you get there:\n1. Start a.\n2. Go on.\nThen: The moment of a.");
    expect(shows("Suggested · not in the Flow yet")).toBe(false);
  });

  it("of an Intended Ruling shows what it would add, and where", () => {
    open(kb([aFlag("a")]));
    press("2");
    expect(shows("Would add to: Clear the list › Step one")).toBe(true);
    expect(shows("Suggested · not in the Flow yet")).toBe(true);
    expect(screen.getByRole("figure").textContent).toContain("I.");
    expect(field().value).toContain("Record an intended behaviour");
  });

  it("of a split shows the condition, and records both situations", () => {
    open(kb([twoFlag]));
    press("2", "3");
    click("the list is shared");
    press("Enter");
    expect(shows("It’s a defect when the list is shared.")).toBe(true);
    expect(shows("Fine in “A long list”. A defect in “A quick list”.")).toBe(true);
    expect(field().value).toContain("- A quick list: a defect here. Two items.\n- A long list: fine here. Two hundred items.");
  });

  it("of Need reproduction is what to try and what to look for, with no prompt", () => {
    open(kb([aFlag("a")]));
    press("3");
    const section = within(screen.getByRole("region", { name: "Try it yourself" }));
    expect(section.getByText("R.")).toBeTruthy();
    expect(section.getByText("O.")).toBeTruthy();
    expect(section.getByText(/open this Case from the Casebook and rule it again/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("keeps an edited prompt, apart from the Ruling, and goes back to Revelio’s", () => {
    const { sent, judged } = open(kb([aFlag("a")]));
    press("1", "3");
    const before = field().value;
    expect(screen.queryByRole("button", { name: "Go back to Revelio’s prompt" })).toBeNull();
    field().focus();
    fireEvent.change(field(), { target: { value: "My own plan." } });
    // Keys are off in the field.
    press("u", "n");
    expect(followed(sent)).toEqual([]);
    press("Escape");
    const ruledAt = (judged()[0] as { entry: CasebookEntry }).entry.date;
    expect(followed(sent)).toEqual([{ type: "followUpCase", flag: "a", was: ruledAt, followUp: { date: expect.any(String), prompt: "My own plan." } }]);
    expect(field().value).toBe("My own plan.");

    click("Go back to Revelio’s prompt");
    expect(field().value).toBe(before);
    expect(followed(sent)[1]).toMatchObject({ followUp: { date: expect.any(String) } });
    expect((followed(sent)[1] as { followUp: object }).followUp).not.toHaveProperty("prompt");
  });

  it("keeps what is typed once the Builder pauses, and when they leave the Case", () => {
    vi.useFakeTimers();
    try {
      const { sent } = open(kb([aFlag("a"), aFlag("b")]));
      press("2");
      field().focus();
      fireEvent.change(field(), { target: { value: "One" } });
      act(() => void vi.advanceTimersByTime(1_000));
      expect(followed(sent)).toMatchObject([{ followUp: { prompt: "One" } }]);
      // An older copy of the Casebook does not take the place of what is typed since.
      fireEvent.change(field(), { target: { value: "One two" } });
      expect(field().value).toBe("One two");
      fireEvent.click(screen.getByRole("button", { name: /Next Case/ }));
      expect(followed(sent)[1]).toMatchObject({ flag: "a", followUp: { prompt: "One two" } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the prompt another window kept, and starts from it", () => {
    const ruled = entry({ ruling: bug });
    const { send, sent } = openCase(ruled);
    field().focus();
    fireEvent.change(field(), { target: { value: "Mine" } });
    const theirs = { ...ruled, followUp: { date: new Date().toISOString(), prompt: "Theirs" } };
    send({ type: "casebook", state: { kind: "kept", cases: { a: theirs } } });
    expect(field().value).toBe("Theirs");
    fireEvent.change(field(), { target: { value: "Theirs and mine" } });
    fireEvent.blur(field());
    expect(followed(sent)).toMatchObject([{ was: theirs.followUp.date, followUp: { prompt: "Theirs and mine" } }]);
  });

  it("hands over the prompt as edited, says where it went, and offers it again", async () => {
    const { sent, send } = open(kb([aFlag("a")]));
    press("1", "1");
    fireEvent.change(field(), { target: { value: "Edited." } });
    click("Ask an agent for a fix plan…");
    expect(await handOver(send, sent)).toMatchObject({ target: "claudeExt", prompt: "Edited." });

    expect(shows("Handed over.")).toBe(true);
    expect(shows("Typed into the Claude Code sidebar: send it from there.")).toBe(true);
    expect(screen.getByRole("button", { name: "Hand it over again" })).toBeTruthy();
    expect(followed(sent).at(-1)).toMatchObject({ followUp: { prompt: "Edited.", handedTo: "claudeExt" } });
  });

  it("hands over nothing when the Builder cancels, nor an empty prompt", async () => {
    const { sent, send } = open(kb([aFlag("a")]));
    press("2");
    click("Ask an agent to record it…");
    send({ type: "handoffTargets", unavailable: {}, last: null });
    await act(async () => click("Cancel"));
    expect(followed(sent)).toEqual([]);
    expect(shows("Handed over.")).toBe(false);
    fireEvent.change(field(), { target: { value: " " } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Ask an agent to record it…" }).disabled).toBe(true);
  });

  it("says no more that the suggestion is not in the Flow once it is handed over", () => {
    openCase(entry({ ruling: { kind: "intended" }, followUp: { date: yesterday, handedTo: "copy" } }));
    expect(shows("Suggested · handed over")).toBe(true);
    expect(shows("Copied: paste it into your agent and send it.")).toBe(true);
  });

  it("starts again with a new Ruling, and Undo gives the earlier one back with its own", () => {
    const before = entry({ ruling: bug, followUp: { date: yesterday, prompt: "Kept.", handedTo: "copy" } });
    const { judged } = openCase(before);
    expect(field().value).toBe("Kept.");
    click("Rule it again");
    press("2");
    expect(field().value).toContain("Record an intended behaviour");
    expect(shows("Handed over.")).toBe(false);
    expect((judged()[0] as { entry: CasebookEntry }).entry).not.toHaveProperty("followUp");
    press("u");
    expect(judged()[1]).toMatchObject({ type: "undoCase", to: before });
    expect(field().value).toBe("Kept.");
  });

  it("undoes a Ruling whose prompt was edited since", () => {
    const { sent, judged } = open(kb([aFlag("a")]));
    press("2");
    fireEvent.change(field(), { target: { value: "Mine" } });
    fireEvent.blur(field());
    press("u");
    expect(judged()[1]).toMatchObject({ type: "undoCase", to: null, was: (followed(sent)[0] as { followUp: { date: string } }).followUp.date });
  });

  it("does not note a handoff on a Ruling that another window changed meanwhile", async () => {
    const { sent, send } = openCase(entry({ ruling: bug }));
    click("Ask an agent for a fix plan…");
    send({ type: "casebook", state: { kind: "kept", cases: { a: entry({ ruling: { kind: "intended" }, date: new Date().toISOString() }) } } });
    await handOver(send, sent);
    expect(followed(sent)).toEqual([]);
  });

  it("shows the saved prompt of a Case that is gone, to read only", () => {
    const { sent } = openCase(entry({ ruling: { kind: "intended" }, followUp: { date: yesterday, prompt: "Kept." } }), []);
    expect(field().value).toBe("Kept.");
    expect(field().readOnly).toBe(true);
    expect(screen.getAllByText("As it was saved")).toHaveLength(2);
    expect(shows("Suggested · not in the Flow yet")).toBe(false);
    expect(screen.queryByRole("button", { name: /Ask an agent|Hand it over/ })).toBeNull();
    fireEvent.blur(field());
    expect(followed(sent)).toEqual([]);
  });

  it("does not ask to rule again a Case that is gone", () => {
    openCase(entry({ ruling: { kind: "repro" } }), []);
    expect(shows("Try it yourself")).toBe(true);
    expect(shows(/rule it again/)).toBe(false);
  });
});

describe("the Casebook", () => {
  const cases: Casebook = {
    a: entry({ ruling: bug }), later: entry(),
    gone: entry({ seen: { ...aCase, title: "A retired Case" }, ruling: { kind: "split", a: "fine", b: "defect", condition: "it is late" } }),
  };
  const openBook = () => open(kb([aFlag("a"), aFlag("later")]), { saved: { name: "casebook" }, casebook: { kind: "kept", cases } });

  it("lists what is to decide, then what is ruled, and filters by Ruling", () => {
    openBook();
    expect(screen.getByRole("heading", { name: "To decide (1)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ruled (2)" })).toBeTruthy();
    click("Split 1");
    expect(screen.queryByRole("heading", { name: /To decide/ })).toBeNull();
    expect(shows("A retired Case")).toBe(true);
    click("Intended 0");
    expect(shows("No Case here.")).toBe(true);
  });

  it("reads a retired Case from its snapshot, which takes no new Ruling", () => {
    const { judged } = openBook();
    click(/A retired Case/);
    expect(shows(/You are reading the copy saved on .* It can’t take a new Ruling\./)).toBe(true);
    expect(shows("One click runs a tool that may not be undone.")).toBe(true);
    expect(shows("“Clicks Approve.”")).toBe(true);
    expect(screen.queryByRole("button", { name: "Rule it again" })).toBeNull();
    // Its Flow is not in this Knowledge base: there is nothing to open.
    expect(screen.queryByRole("button", { name: /Approve a tool call/ })).toBeNull();
    press("1", "2", "u");
    expect(judged()).toEqual([]);
    press("n");
    expect(heading()).toBe("Casebook");
  });

  it("does not say a Case is gone while its Flag cannot be read", () => {
    open(kb([aFlag("a")], { unreadableFlags: [{ flag: 'Flag "Later"', id: "later", wrong: ["is missing `why`"] }] }), {
      saved: { name: "case", flag: "later" }, casebook: { kind: "kept", cases: { later: entry() } },
    });
    expect(shows(/Revelio can’t read this Case’s Flag now\./)).toBe(true);
    expect(shows(/no longer in the current/)).toBe(false);
  });

  it("goes back to it after a Case decided later again", () => {
    const { kept } = openBook();
    click(/Case later/);
    expect(kept.page).toEqual({ name: "case", flag: "later" });
    press("d");
    expect(heading()).toBe("Casebook");
  });

  it("says when it is empty", () => {
    open(kb([]), { saved: { name: "casebook" } });
    expect(shows("Nothing in your Casebook yet")).toBe(true);
  });
});

describe("the states", () => {
  const bad = { unreadableFlags: [{ flag: 'Flag "Bad"', wrong: ["is missing `walkthrough.moment`"] }] };

  it("reads the Knowledge base before anything else", () => {
    const listeners: ((message: ExtensionMessage) => void)[] = [];
    render(<App host={{ post: () => {}, savedPage: () => ({ name: "cases" }), savePage: () => {}, onMessage: (listener) => { listeners.push(listener); return () => {}; } }} />);
    expect(heading()).toBe("Reading the Knowledge base…");
    act(() => listeners.forEach((listener) => listener({ type: "knowledgeBase", knowledgeBase: kb([aFlag("a")]) })));
    expect(heading()).toBe("Reading the Knowledge base…");
  });

  it("offers to map an app with no Knowledge base", () => {
    const { send } = open({ ...kb([]), areas: {}, flows: {} });
    expect(heading()).toBe("pantry has no Knowledge base yet");
    click("Map it with the agent");
    send({ type: "handoffTargets", unavailable: {}, last: null });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("tells no Case yet from no new Case", () => {
    open(kb([]));
    expect(heading()).toBe("No Cases to judge yet");
    cleanup();
    open(kb([aFlag("a")]), { casebook: { kind: "kept", cases: { a: entry() } } });
    expect(heading()).toBe("No new Cases");
    click("See the Undecided Case");
    expect(screen.getByRole("button", { name: "Undecided 1" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("names one unreadable Flag above the Cases it leaves readable", () => {
    const { sent } = open(kb([aFlag("a")], bad));
    expect(heading()).toBe("Case a");
    const notice = within(screen.getByRole("complementary", { name: "Flags Revelio could not read" }));
    expect(notice.getByText('knowledge-base/flows/clear-the-list.yaml: Flag "Bad" is missing `walkthrough.moment`.')).toBeTruthy();
    fireEvent.click(notice.getByRole("button", { name: "Open the file" }));
    expect(sent).toContainEqual({ type: "openFlowFile", flow: "clear-the-list" });
    press("2");
    expect(shows("The reason of a.")).toBe(true);
  });

  it("says no new Case can be shown when a Flag cannot be read, and reads again", () => {
    const { sent } = open(kb([], bad));
    expect(heading()).toBe("Revelio couldn’t read the Cases");
    expect(shows("One Flow has a Flag Revelio can’t read, so no new Case can be shown until it’s fixed.")).toBe(true);
    sent.length = 0;
    click("Read it again");
    expect(sent).toEqual([{ type: "ready" }]);
  });

  it("takes no Ruling while the Casebook cannot be read, and names the file", () => {
    const { judged, send } = open(kb([aFlag("a")]), { casebook: { kind: "unreadable", file: "/home/b/casebook.json", detail: "Unexpected end" } });
    expect(heading()).toBe("Revelio couldn’t read your Casebook");
    expect(shows("/home/b/casebook.json: Unexpected end")).toBe(true);
    press("2", "d");
    expect(judged()).toEqual([]);
    send({ type: "casebook", state: { kind: "kept", cases: {} } });
    expect(heading()).toBe("Case a");
  });

  it("shows no Case with nowhere to keep a Ruling", () => {
    open(kb([aFlag("a")]), { casebook: { kind: "nowhere" } });
    expect(heading()).toBe("There is nowhere to keep your Rulings yet");
  });

  it("starts with the first Case written while it waits", () => {
    const { send } = open(kb([]));
    send({ type: "knowledgeBase", knowledgeBase: kb([aFlag("a")]) });
    expect(heading()).toBe("Case a");
    expect(shows("Section 1 · Case 1 of 1")).toBe(true);
  });
});
