import { describe, expect, it } from "vitest";
import type { KnowledgeBase } from "../../src/messages";
import { happenings, recordHappenings, since } from "./happening-now";

type Flow = NonNullable<KnowledgeBase["flows"][string]>;

const qa = { setup: [], steps: [] };
const flow = (name: string, parts: string[] = [], goal = `The goal of ${name}.`): Flow => ({
  name,
  area: "list",
  actor: "cook",
  goal,
  trigger: "Something happens.",
  paths: [{ id: "main", name: "Main path", outcome: "Done.", qa, steps: [{ id: "one", does: "Does it.", parts }] }],
});
const kb = (flows: KnowledgeBase["flows"], toWrite: Record<string, string> = {}): KnowledgeBase => ({
  repo: { name: "pantry", root: "/apps/pantry" },
  actors: {},
  areas: {
    list: {
      name: "Grocery list",
      is: "The list.",
      flows_to_write: Object.fromEntries(Object.entries(toWrite).map(([id, name]) => [id, { name, is: `${name}.` }])),
    },
  },
  flows,
  parts: {},
});

const at = Date.parse("2026-11-28T12:00:00Z");
const texts = (before: KnowledgeBase, after: KnowledgeBase) => happenings(before, after, at).map((each) => each.text);

describe("happenings", () => {
  it("says nothing when nothing changed", () => {
    expect(happenings(kb({ add: flow("Add an item") }), kb({ add: flow("Add an item") }), at)).toEqual([]);
  });

  it("says a Flow was saved, from its file, at that time, in the toast too", () => {
    expect(happenings(kb({}), kb({ add: flow("Add an item") }), at)).toEqual([
      { text: "Saved the Flow “Add an item”", source: "file", at, file: "knowledge-base/flows/add.yaml", toast: true },
    ]);
  });

  it("says a new Flow's Parts were linked to it", () => {
    expect(texts(kb({}), kb({ add: flow("Add an item", ["box", "list", "box"]) }))).toEqual([
      "Saved the Flow “Add an item”",
      "Linked 2 Parts to “Add an item”",
    ]);
  });

  it("says a Flow was changed", () => {
    expect(texts(kb({ add: flow("Add an item") }), kb({ add: flow("Add an item", [], "Another goal.") }))).toEqual([
      "Changed the Flow “Add an item”",
    ]);
  });

  it("says how many Parts were linked to a Flow, and not that it was changed when nothing else was", () => {
    expect(texts(kb({ add: flow("Add an item", ["box"]) }), kb({ add: flow("Add an item", ["box", "list"]) }))).toEqual([
      "Linked 1 Part to “Add an item”",
    ]);
  });

  it("says a Flow was changed when a Part was taken out of it", () => {
    expect(texts(kb({ add: flow("Add an item", ["box", "list"]) }), kb({ add: flow("Add an item", ["box"]) }))).toEqual([
      "Changed the Flow “Add an item”",
    ]);
  });

  it("says a Flow was removed", () => {
    expect(texts(kb({ add: flow("Add an item") }), kb({}))).toEqual(["Removed the Flow “Add an item”"]);
  });

  it("says a Flow to write was added, and not that it was removed once it is written", () => {
    expect(texts(kb({}), kb({}, { share: "Share the list" }))).toEqual(["Added the Flow to write “Share the list”"]);
    expect(texts(kb({}, { share: "Share the list" }), kb({ share: flow("Share the list") }))).toEqual(["Saved the Flow “Share the list”"]);
  });
});

describe("since", () => {
  it("says how long ago, in seconds, then minutes, then hours", () => {
    expect(since(at, at + 2_000)).toBe("now");
    expect(since(at, at + 12_000)).toBe("12s ago");
    expect(since(at, at + 3 * 60_000)).toBe("3 min ago");
    expect(since(at, at + 2 * 3_600_000)).toBe("2 h ago");
  });
});

describe("recordHappenings", () => {
  const record = (...names: string[]) => ({ areas: names.map((name) => ({ name, state: "not gone into" })), files: {} });
  const said = (...[before, after]: [Parameters<typeof recordHappenings>[0], Parameters<typeof recordHappenings>[1]]) =>
    recordHappenings(before, after, at);
  const file = "knowledge-base/mapping-record.md";

  it("says the Mapping record was saved and which Areas it found, in the toast too", () => {
    expect(said(null, record("Grocery list", "Account"))).toEqual([
      { text: "Saved knowledge-base/mapping-record.md", source: "file", at, file, toast: true },
      { text: "Found 2 Areas: Grocery list, Account", source: "file", at, file, toast: true },
    ]);
  });

  it("says the Areas once they are in a record already there", () => {
    expect(said(record(), record("Account")).map((each) => each.text)).toEqual(["Found 1 Area: Account"]);
  });

  it("says nothing of Areas already found, nor of a record removed", () => {
    expect(said(record("Account"), record("Account", "Meal plan"))).toEqual([]);
    expect(said(record("Account"), null)).toEqual([]);
    expect(said(null, null)).toEqual([]);
  });
});
