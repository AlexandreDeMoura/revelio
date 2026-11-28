import { describe, expect, it } from "vitest";
import type { KnowledgeBase } from "../../src/messages";
import { toOverview, writePrompt } from "./to-overview";

const qa = { setup: [], steps: [] };
const flow = (name: string, area: string, more: Partial<NonNullable<KnowledgeBase["flows"][string]>> = {}) => ({
  name,
  area,
  actor: "cook",
  goal: `The goal of ${name}.`,
  trigger: "Something happens.",
  paths: [{ id: "main", name: "Main path", outcome: "Done.", qa, steps: [] }],
  ...more,
});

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
    "add-an-item": flow("Add an item", "list", { preconditions: [{ flow_to_write: "plan-meals", so_that: "Meals are planned." }] }),
    "sign-up": flow("Sign up with an email", "account", { actor: "stranger" }),
    "check-off": flow("Check off an item", "list"),
    "export-list": flow("Export the list", "printing"),
  },
  parts: {},
};

describe("toOverview", () => {
  it("counts the Flows written and the Flows to write", () => {
    const overview = toOverview(kb);
    expect(overview).toMatchObject({ app: "pantry", written: 4, toWrite: 3 });
  });

  it("lists the Areas of areas.yaml in order, then the Areas a Flow names that areas.yaml lacks", () => {
    const { areas } = toOverview(kb);
    expect(areas.map((area) => [area.name, area.flows.map((each) => each.name), area.toWrite])).toEqual([
      ["Grocery list", ["Add an item", "Check off an item"], 2],
      ["Account", ["Sign up with an email"], 0],
      ["Meal plan", [], 1],
      ["printing", ["Export the list"], 0],
    ]);
  });

  it("names each Flow's Actor, or its id when actors.yaml lacks it", () => {
    const { areas } = toOverview(kb);
    expect(areas[0]?.flows[0]).toEqual({ id: "add-an-item", name: "Add an item", actor: "Cook" });
    expect(areas[1]?.flows[0]?.actor).toBe("stranger");
  });

  it("puts first the Flows to write that written Flows depend on, the most depended on first", () => {
    const depended = {
      ...kb,
      flows: {
        ...kb.flows,
        "remove-an-item": flow("Remove an item", "list", { preconditions: [{ flow_to_write: "share-the-list", so_that: "Shared." }] }),
        "rename-an-item": flow("Rename an item", "list", { preconditions: [{ flow_to_write: "share-the-list", so_that: "Shared." }] }),
      },
    };
    expect(toOverview(depended).waited).toEqual([
      { id: "share-the-list", name: "Share the list", dependents: 2 },
      { id: "plan-meals", name: "Plan the week's meals", dependents: 1 },
    ]);
  });

  it("gives the Overview no commit, no changes not committed and no examples of an Area", () => {
    expect(Object.keys(toOverview(kb)).sort()).toEqual(["app", "areas", "toWrite", "waited", "written"]);
  });
});

describe("writePrompt", () => {
  it("asks the agent to carry on mapping the app, or to write one Flow to write", () => {
    expect(writePrompt()).toBe("/map-the-app");
    expect(writePrompt("Share the list")).toBe("/map-the-app Write the Flow to write “Share the list”.");
  });
});
