// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverviewList } from "./overview-list";
import type { Overview, OverviewFlow, OverviewFlowToWrite } from "./to-overview";

afterEach(cleanup);

const written = (id: string, name: string, more: Partial<OverviewFlow> = {}): OverviewFlow => ({
  id,
  name,
  actor: "Cook",
  parts: [],
  needs: [],
  neededBy: [],
  isNew: false,
  ...more,
});
const toWrite = (id: string, name: string, more: Partial<OverviewFlowToWrite> = {}): OverviewFlowToWrite => ({
  id,
  name,
  is: `${name}.`,
  dependents: 0,
  startHere: false,
  ...more,
});

const overview: Overview = {
  app: "pantry",
  written: 3,
  toWrite: 3,
  newFlows: 0,
  areas: [
    {
      id: "list",
      name: "Grocery list",
      flows: [
        written("add-an-item", "Add an item to the list", { parts: ["a", "b", "c", "d", "e"], needs: ["Sign up with an email"] }),
        written("check-off", "Check off items in the store"),
      ],
      toWrite: [toWrite("sort", "Sort the list"), toWrite("print", "Print the list", { dependents: 2 })],
    },
    {
      id: "account",
      name: "Account",
      flows: [written("sign-up", "Sign up with an email", { parts: ["f"], neededBy: ["Add an item to the list"] })],
      toWrite: [],
    },
    { id: "meals", name: "Meal plan", flows: [], toWrite: [toWrite("plan-meals", "Plan the week’s meals", { dependents: 1, startHere: true })] },
  ],
  next: { flowsToWrite: [], areasLeft: [] },
  links: [],
};

// The list, with the Areas named in `opened` open, as the page keeps them.
function list(shown: Overview = overview, opened: string[] = shown.areas.map((each) => each.id)) {
  const onOpenFlow = vi.fn();
  function Kept() {
    const [open, setOpen] = useState<ReadonlySet<string>>(new Set(opened));
    const onToggle = (id: string) =>
      setOpen((was) => {
        const now = new Set(was);
        if (!now.delete(id)) now.add(id);
        return now;
      });
    return <OverviewList overview={shown} open={open} onToggle={onToggle} onOpenFlow={onOpenFlow} />;
  }
  return { ...render(<Kept />), onOpenFlow };
}

// The text of an element, with a space between the texts of its elements, as the page shows them.
function text(element: Element | null): string {
  const walker = document.createTreeWalker(element!, NodeFilter.SHOW_TEXT);
  const pieces: string[] = [];
  while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? "");
  return pieces.join(" ").replace(/\s+/g, " ").trim();
}
const area = (name: RegExp) => screen.getByRole("button", { name });

describe("OverviewList", () => {
  it("shows each Area with how many of its Flows are written", () => {
    list();
    const grocery = area(/Grocery list/);
    expect(text(grocery)).toContain("Grocery list 2 of 4 written");
    expect(within(grocery).getByRole("img", { name: "2 of 4 written" }).children).toHaveLength(4);
    expect(text(area(/Account/))).toContain("1 of 1 written");
    expect(text(area(/Meal plan/))).toContain("0 of 1 written");
  });

  it("shows only the Areas it is given open, and opens and closes one on a click", () => {
    list(overview, []);
    expect(area(/Grocery list/).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /^Add an item to the list/ })).toBeNull();
    fireEvent.click(area(/Grocery list/));
    expect(area(/Grocery list/).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /^Add an item to the list/ })).toBeTruthy();
    fireEvent.click(area(/Grocery list/));
    expect(screen.queryByRole("button", { name: /^Add an item to the list/ })).toBeNull();
  });

  it("shows a written Flow with its Actor, the Flow it needs first and its Parts, and opens it", () => {
    const { onOpenFlow } = list();
    const add = screen.getByRole("button", { name: /^Add an item to the list/ });
    expect(text(add)).toContain("Cook · needs “Sign up with an email” first");
    expect(text(add)).toContain("5 Parts");
    fireEvent.click(add);
    expect(onOpenFlow).toHaveBeenCalledWith("add-an-item");
  });

  it("says which written Flow a Flow is needed before", () => {
    list();
    expect(text(screen.getByRole("button", { name: /^Sign up with an email/ }))).toContain(
      "Cook · needed before “Add an item to the list”",
    );
    expect(text(screen.getByRole("button", { name: /^Sign up with an email/ }))).toContain("1 Part");
  });

  it("names each of several Flows a Flow needs first", () => {
    const many: Overview = {
      ...overview,
      areas: [{ id: "list", name: "Grocery list", toWrite: [], flows: [written("add", "Add", { needs: ["One", "Two", "Three", "Four"] })] }],
    };
    list(many);
    expect(text(screen.getByRole("button", { name: /Add/ }))).toContain("Cook · needs “One”, “Two” and 2 others first");
  });

  it("shows each Flow to write by name, and the one to start with", () => {
    list();
    const rows = screen.getAllByRole("listitem").map(text);
    expect(rows).toContain("Sort the list Still to write.");
    expect(rows).toContain("Print the list Still to write. 2 written Flows already depend on it.");
    expect(rows).toContain("Plan the week’s meals Start here Still to write. A written Flow already depends on it.");
    expect(screen.queryByRole("button", { name: /Sort the list/ })).toBeNull();
  });

  it("marks a new Flow as not committed yet, in its row and in its Area's bar, after the Flows committed", () => {
    const fresh: Overview = {
      ...overview,
      newFlows: 1,
      areas: [
        {
          id: "list",
          name: "Grocery list",
          flows: [written("add-an-item", "Add an item to the list", { isNew: true, parts: ["a"] }), written("check-off", "Check off items in the store")],
          toWrite: [toWrite("sort", "Sort the list")],
        },
      ],
    };
    list(fresh);
    const add = screen.getByRole("button", { name: /^Add an item to the list/ });
    expect(text(add)).toContain("Add an item to the list New · not committed Cook");
    expect(add.classList.contains("new")).toBe(true);
    expect(text(screen.getByRole("button", { name: /^Check off items/ }))).not.toContain("New");
    const bar = within(area(/Grocery list/)).getByRole("img", { name: "2 of 3 written, 1 new and not committed yet" });
    expect([...bar.children].map((segment) => segment.className)).toEqual(["written", "written new", ""]);
  });

  it("explains the marks", () => {
    list();
    expect(text(screen.getByRole("list", { name: "What the marks mean" }))).toBe(
      "Flow written Flow still to write New, not committed yet Part: the code that makes a Flow work",
    );
  });
});
