import { describe, expect, it } from "vitest";
import type { KnowledgeBase } from "../../src/messages";
import { toOverview, writePrompt } from "./to-overview";

type Flow = NonNullable<KnowledgeBase["flows"][string]>;

const qa = { setup: [], steps: [] };
const flow = (name: string, area: string, more: Partial<Flow> = {}): Flow => ({
  name,
  area,
  actor: "cook",
  goal: `The goal of ${name}.`,
  trigger: "Something happens.",
  paths: [{ id: "main", name: "Main path", outcome: "Done.", qa, steps: [] }],
  ...more,
});
const steps = (...parts: string[][]) => parts.map((named, i) => ({ id: `s${i}`, does: "Does it.", parts: named }));
const needs = (target: { flow: string } | { flow_to_write: string }) => ({ ...target, so_that: "It is done." });
const part = (name: string) => ({ name, is: `${name}.`, anchors: [] });

const kb: KnowledgeBase = {
  repo: { name: "pantry", root: "/apps/pantry" },
  actors: { cook: { name: "Cook", is: "Does the shopping." } },
  areas: {
    list: {
      name: "Grocery list",
      is: "The list.",
      flows_to_write: {
        "share-the-list": { name: "Share the list", is: "Gives the list to the household." },
        "sort-the-list": { name: "Sort the list", is: "Puts the list in aisle order." },
      },
    },
    account: { name: "Account", is: "Who the Cook is." },
    meals: { name: "Meal plan", is: "The week's meals.", flows_to_write: { "plan-meals": { name: "Plan the week's meals", is: "Picks a meal a day." } } },
  },
  flows: {
    "add-an-item": flow("Add an item", "list", { preconditions: ["The list is open.", needs({ flow_to_write: "plan-meals" })] }),
    "sign-up": flow("Sign up with an email", "account", { actor: "stranger" }),
    "check-off": flow("Check off an item", "list", { preconditions: [needs({ flow: "add-an-item" })] }),
    "export-list": flow("Export the list", "printing"),
  },
  parts: {},
};

describe("toOverview", () => {
  it("counts the Flows written and the Flows to write", () => {
    expect(toOverview(kb)).toMatchObject({ app: "pantry", written: 4, toWrite: 3 });
  });

  it("lists the Areas of areas.yaml in order, then the Areas a Flow names that areas.yaml lacks", () => {
    const { areas } = toOverview(kb);
    expect(
      areas.map((area) => [area.name, area.flows.map((each) => each.name), area.toWrite.map((each) => each.name)]),
    ).toEqual([
      ["Grocery list", ["Add an item", "Check off an item"], ["Share the list", "Sort the list"]],
      ["Account", ["Sign up with an email"], []],
      ["Meal plan", [], ["Plan the week's meals"]],
      ["printing", ["Export the list"], []],
    ]);
  });

  it("names each Flow's Actor, or its id when actors.yaml lacks it", () => {
    const { areas } = toOverview(kb);
    expect(areas[0]?.flows[0]).toMatchObject({ id: "add-an-item", name: "Add an item", actor: "Cook" });
    expect(areas[1]?.flows[0]?.actor).toBe("stranger");
  });

  it("names, once each, the Parts that the Steps of a Flow's main path and Variants name, when the knowledge base has them", () => {
    const withParts: KnowledgeBase = {
      ...kb,
      flows: {
        "add-an-item": flow("Add an item", "list", {
          paths: [
            { id: "main", name: "Main path", outcome: "Done.", qa, steps: steps(["box", "list"], ["list"]) },
            { id: "offline", name: "Offline", outcome: "Kept.", qa, steps: steps(["box"], ["queue", "gone"]) },
          ],
        }),
      },
      parts: { box: part("Add item box"), list: part("The list"), queue: part("Offline queue") },
    };
    expect(toOverview(withParts).areas[0]?.flows[0]?.parts).toEqual(["box", "list", "queue"]);
  });

  it("says which Flows, written or to write, each written Flow needs first, and which written Flows need it", () => {
    const flows = Object.fromEntries(toOverview(kb).areas.flatMap((area) => area.flows).map((each) => [each.id, each]));
    expect(flows["add-an-item"]).toMatchObject({ needs: ["Plan the week's meals"], neededBy: ["Check off an item"] });
    expect(flows["check-off"]).toMatchObject({ needs: ["Add an item"], neededBy: [] });
    expect(flows["sign-up"]).toMatchObject({ needs: [], neededBy: [] });
  });

  it("leaves out a precondition that names a Flow the knowledge base lacks", () => {
    const missing = { ...kb, flows: { "add-an-item": flow("Add an item", "list", { preconditions: [needs({ flow: "gone" })] }) } };
    expect(toOverview(missing).areas[0]?.flows[0]?.needs).toEqual([]);
    expect(toOverview(missing).links).toEqual([]);
  });

  it("gives each Flow to write what it is and how many written Flows depend on it", () => {
    const meals = toOverview(kb).areas[2]?.toWrite[0];
    expect(meals).toEqual({ id: "plan-meals", name: "Plan the week's meals", is: "Picks a meal a day.", dependents: 1, startHere: true });
    expect(toOverview(kb).areas[0]?.toWrite[0]).toMatchObject({ dependents: 0, startHere: false });
  });

  it("starts with the one Flow to write that the most written Flows depend on, the first in areas.yaml on a tie", () => {
    const depended: KnowledgeBase = {
      ...kb,
      flows: {
        ...kb.flows,
        "remove-an-item": flow("Remove an item", "list", { preconditions: [needs({ flow_to_write: "share-the-list" })] }),
        "rename-an-item": flow("Rename an item", "list", { preconditions: [needs({ flow_to_write: "share-the-list" })] }),
      },
    };
    const toWrite = (overview: ReturnType<typeof toOverview>) => overview.areas.flatMap((area) => area.toWrite);
    expect(toWrite(toOverview(depended)).filter((each) => each.startHere).map((each) => each.id)).toEqual(["share-the-list"]);

    const tie: KnowledgeBase = {
      ...kb,
      flows: { ...kb.flows, "remove-an-item": flow("Remove an item", "list", { preconditions: [needs({ flow_to_write: "share-the-list" })] }) },
    };
    expect(toWrite(toOverview(tie)).filter((each) => each.startHere).map((each) => each.id)).toEqual(["share-the-list"]);
  });

  it("starts with no Flow to write when no written Flow depends on one", () => {
    const none = { ...kb, flows: { "sign-up": kb.flows["sign-up"] } };
    expect(toOverview(none).areas.flatMap((area) => area.toWrite).some((each) => each.startHere)).toBe(false);
  });

  it("counts a written Flow that names a Flow to write twice as one", () => {
    const twice = {
      ...kb,
      flows: { "add-an-item": flow("Add an item", "list", { preconditions: [needs({ flow_to_write: "plan-meals" }), needs({ flow_to_write: "plan-meals" })] }) },
    };
    expect(toOverview(twice).areas[2]?.toWrite[0]?.dependents).toBe(1);
    expect(toOverview(twice).links).toEqual([{ from: "plan-meals", to: "add-an-item" }]);
  });

  it("maps next the Flows to write that written Flows depend on, the most depended on first, then what each Area has left", () => {
    const depended: KnowledgeBase = {
      ...kb,
      flows: {
        ...kb.flows,
        "remove-an-item": flow("Remove an item", "list", { preconditions: [needs({ flow_to_write: "share-the-list" })] }),
        "rename-an-item": flow("Rename an item", "list", { preconditions: [needs({ flow_to_write: "share-the-list" })] }),
      },
    };
    const { next } = toOverview(depended);
    expect(next.flowsToWrite.map((each) => [each.name, each.area, each.dependents])).toEqual([
      ["Share the list", "Grocery list", 2],
      ["Plan the week's meals", "Meal plan", 1],
    ]);
    expect(next.areasLeft).toEqual([{ area: "Grocery list", toWrite: 1 }]);
  });

  it("joins each Flow, written or to write, to the written Flow that needs it first", () => {
    expect(toOverview(kb).links).toEqual([
      { from: "plan-meals", to: "add-an-item" },
      { from: "add-an-item", to: "check-off" },
    ]);
  });

  it("marks as new the written Flows whose file is not committed yet, and counts them", () => {
    const overview = toOverview(kb, ["check-off", "export-list", "gone"]);
    const flows = Object.fromEntries(overview.areas.flatMap((area) => area.flows).map((each) => [each.id, each.isNew]));
    expect(flows).toEqual({ "add-an-item": false, "check-off": true, "sign-up": false, "export-list": true });
    expect(overview.newFlows).toBe(2);
  });

  it("marks no Flow as new when git names none", () => {
    const overview = toOverview(kb);
    expect(overview.areas.flatMap((area) => area.flows).some((each) => each.isNew)).toBe(false);
    expect(overview.newFlows).toBe(0);
  });

  it("gives the Overview only what the page shows", () => {
    expect(Object.keys(toOverview(kb)).sort()).toEqual(["app", "areas", "links", "newFlows", "next", "toWrite", "written"]);
  });
});

describe("writePrompt", () => {
  it("asks the agent to carry on mapping the app, or to write one Flow to write", () => {
    expect(writePrompt()).toBe("/map-the-app");
    expect(writePrompt("Share the list")).toBe("/map-the-app Write the Flow to write “Share the list”.");
  });
});
