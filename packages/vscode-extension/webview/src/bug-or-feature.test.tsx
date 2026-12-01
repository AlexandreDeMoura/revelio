// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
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
  if (view !== "browser") send({ type: "casebook", state: casebook });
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

  it("has no Bug or Feature? in the browser, nor any of its pages", () => {
    open(kb([aFlag("a")]), { saved: { name: "cases" }, view: "browser" });
    expect(screen.queryByRole("region", { name: "Bug or Feature?" })).toBeNull();
    expect(heading()).toBe("pantry");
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
    expect(document.activeElement?.textContent).toBe("What the Knowledge base says");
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
