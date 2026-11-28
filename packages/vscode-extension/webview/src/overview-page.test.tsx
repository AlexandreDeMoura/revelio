// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverviewPage, type OverviewActions } from "./overview-page";
import type { Overview } from "./to-overview";

afterEach(cleanup);

const written = (id: string, name: string) => ({ id, name, actor: "Cook", parts: [], needs: [], neededBy: [] });
const toWrite = (id: string, startHere = false) => ({ id, name: id, is: `${id}.`, dependents: startHere ? 1 : 0, startHere });

const overview: Overview = {
  app: "pantry",
  written: 4,
  toWrite: 5,
  areas: [
    {
      id: "list",
      name: "Grocery list",
      toWrite: ["sort", "print", "scan", "reorder"].map((id) => toWrite(id)),
      flows: [
        written("add-an-item", "Add an item to the list"),
        written("share", "Share the list with the household"),
        written("check-off", "Check off items in the store"),
      ],
    },
    { id: "account", name: "Account", toWrite: [], flows: [written("sign-up", "Sign up with an email")] },
    { id: "meals", name: "Meal plan", toWrite: [toWrite("plan-meals", true)], flows: [] },
  ],
  next: { flowsToWrite: [{ ...toWrite("plan-meals", true), area: "Meal plan" }], areasLeft: [{ area: "Grocery list", toWrite: 4 }] },
  links: [],
};

function page(shown: Overview = overview) {
  const actions: OverviewActions = { openFlow: vi.fn() };
  return { ...render(<OverviewPage overview={shown} actions={actions} />), actions };
}

const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, " ").trim();

describe("OverviewPage", () => {
  it("names the app and says how far the map has come", () => {
    page();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("pantry");
    expect(screen.getByText(/are written\./).textContent).toBe("4 Flows are written. 5 more are waiting to be written.");
    expect(screen.getByRole("img", { name: "4 of 9 Flows written" })).toBeTruthy();
  });

  it("says when no Flow is written yet", () => {
    page({ ...overview, written: 0, areas: [{ id: "meals", name: "Meal plan", toWrite: [toWrite("plan-meals")], flows: [] }] });
    expect(screen.getByText(/No Flow is written yet/).textContent).toBe("No Flow is written yet. 5 are waiting to be written.");
  });

  it("has no last commit, no Still to write, no Read it again and no words: the map or the list takes their place", () => {
    page();
    expect(screen.queryByRole("region", { name: "In the last commit" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Still to write" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Read it again" })).toBeNull();
    expect(screen.queryByText(/Knowledge base read/)).toBeNull();
    expect(screen.queryByText(/changed on your computer/)).toBeNull();
    expect(screen.queryByText("Get to know the words")).toBeNull();
  });

  it("lists the Areas with their Flows, and opens a Flow", () => {
    const { actions } = page();
    const areas = screen.getByRole("region", { name: "Areas" });
    expect(text(areas)).toContain("3 Areas · 9 Flows");
    expect(within(within(areas).getByRole("button", { name: /Grocery list/ })).getByText("3 written · 4 to write")).toBeTruthy();
    expect(within(within(areas).getByRole("button", { name: /Account/ })).getByText("1 written")).toBeTruthy();
    expect(within(within(areas).getByRole("button", { name: /Meal plan/ })).getByText("0 written · 1 to write")).toBeTruthy();
    expect(within(areas).getByText("4 Flows still to write")).toBeTruthy();
    expect(within(areas).getByText("1 Flow still to write")).toBeTruthy();

    fireEvent.click(within(areas).getByRole("button", { name: /Sign up with an email/ }));
    expect(actions.openFlow).toHaveBeenCalledWith("sign-up");
  });

  it("closes an Area and opens it again", () => {
    page();
    const list = screen.getByRole("button", { name: /Grocery list/ });
    expect(list.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(list);
    expect(list.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /Add an item to the list/ })).toBeNull();
    fireEvent.click(list);
    expect(screen.getByRole("button", { name: /Add an item to the list/ })).toBeTruthy();
  });
});
