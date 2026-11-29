import { describe, expect, it } from "vitest";
import type { KnowledgeBase } from "../../src/messages";
import { findHits, searchEntries, toNavigation } from "./to-navigation";

const qa = { setup: [], steps: [] };
const step = (parts: string[], i: number) => ({ id: `step-${i}`, does: "Does it.", parts });
const flow = (name: string, area: string, parts: string[][] = [[]], variants: string[][][] = []) => ({
  name,
  area,
  actor: "cook",
  goal: "A goal.",
  trigger: "Something happens.",
  paths: [
    { id: "main", name: "Main path", outcome: "Done.", qa, steps: parts.map(step) },
    ...variants.map((steps, i) => ({ id: `v${i}`, name: `Variant ${i}`, when: "When.", outcome: "Else.", qa, divergesAt: 0, steps: steps.map(step) })),
  ],
});

const kb: KnowledgeBase = {
  repo: { name: "pantry", root: "/apps/pantry" },
  actors: { cook: { name: "Cook", is: "Does the shopping." } },
  areas: {
    list: { name: "Grocery list", is: "The list.", flows_to_write: { share: { name: "Share the list", is: "Shares it." } } },
    meals: { name: "Meal plan", is: "The week.", flows_to_write: { plan: { name: "Plan the week", is: "Plans it." } } },
  },
  flows: {
    "check-off": flow("Check off items", "list", [["sync"]]),
    "add-an-item": flow("Add an item to the list", "list", [["box", "sync"], ["sync"]], [[["box"]], [["lost"]]]),
    "sign-up": flow("Sign up with an email", "account", [["box"]]),
  },
  parts: {
    box: { name: "Add item box", is: "Reads what the Cook types.", anchors: [] },
    sync: { name: "List sync", is: "Sends each change.", anchors: [] },
  },
};

describe("toNavigation", () => {
  it("lists every Area in the order of areas.yaml, then the Areas a Flow names that areas.yaml lacks", () => {
    expect(toNavigation(kb).map((area) => area.name)).toEqual(["Grocery list", "Meal plan", "account"]);
  });

  it("gives each Area its Flows, with their Steps and Variants, and the names of its Flows to write", () => {
    const [list, meals] = toNavigation(kb);
    expect(list!.flows).toEqual([
      { id: "check-off", name: "Check off items", steps: 1, variants: 0 },
      { id: "add-an-item", name: "Add an item to the list", steps: 2, variants: 2 },
    ]);
    expect(list!.toWrite).toEqual(["Share the list"]);
    expect(meals).toEqual({ id: "meals", name: "Meal plan", flows: [], toWrite: ["Plan the week"] });
  });

  it("says how long ago git last saw each Flow change, when it has said", () => {
    const now = Date.parse("2026-11-29T12:00:00Z");
    const last = { sha: "7c2e9a4f", subject: "Parse quantities", date: "2026-11-29T07:00:00Z", files: [] };
    const [list] = toNavigation(kb, { "add-an-item": { last, uncommitted: false } }, now);
    expect(list!.flows[1]!.changed).toBe("5 hours ago");
    expect(list!.flows[0]!.changed).toBeUndefined();
  });
});

describe("searchEntries", () => {
  it("names every Flow with its Area, in the order of the Overview", () => {
    const flows = searchEntries(kb).filter((entry) => entry.kind === "flow");
    expect(flows.map((entry) => [entry.name, entry.where])).toEqual([
      ["Check off items", "Grocery list"],
      ["Add an item to the list", "Grocery list"],
      ["Sign up with an email", "account"],
    ]);
  });

  it("names each Part once for each Flow that names it, at the first Step that does, the main path first", () => {
    const parts = searchEntries(kb).filter((entry) => entry.kind === "part");
    expect(parts).toEqual([
      { kind: "part", name: "List sync", where: "Check off items", flow: "check-off", path: "main", step: 0, part: "sync" },
      { kind: "part", name: "Add item box", where: "Add an item to the list", flow: "add-an-item", path: "main", step: 0, part: "box" },
      { kind: "part", name: "List sync", where: "Add an item to the list", flow: "add-an-item", path: "main", step: 0, part: "sync" },
      { kind: "part", name: "Add item box", where: "Sign up with an email", flow: "sign-up", path: "main", step: 0, part: "box" },
    ]);
  });

  it("finds a Part a Variant alone names on that Variant", () => {
    const only = { ...kb, flows: { "add-an-item": flow("Add an item", "list", [[]], [[["box"]]]) } };
    expect(searchEntries(only).find((entry) => entry.kind === "part")).toMatchObject({ path: "v0", step: 0, part: "box" });
  });
});

describe("findHits", () => {
  const entries = searchEntries(kb);

  it("finds the Flows and the Parts whose name has the text, whatever its case, and marks it", () => {
    const { flows, parts } = findHits(entries, "LIST");
    expect(flows.map((hit) => [hit.before, hit.match, hit.after])).toEqual([["Add an item to the ", "list", ""]]);
    expect(parts.map((hit) => [hit.before, hit.match, hit.after, hit.entry.where])).toEqual([
      ["", "List", " sync", "Check off items"],
      ["", "List", " sync", "Add an item to the list"],
    ]);
  });

  it("finds everything when nothing is typed, and nothing when no name has the text", () => {
    expect(findHits(entries, "  ").flows).toHaveLength(3);
    expect(findHits(entries, "").parts[0]).toMatchObject({ before: "", match: "", after: "List sync" });
    expect(findHits(entries, "basket")).toEqual({ flows: [], parts: [] });
  });
});
