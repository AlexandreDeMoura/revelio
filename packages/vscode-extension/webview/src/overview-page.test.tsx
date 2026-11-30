// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveWork } from "./activity";
import type { Happening } from "./happening-now";
import { OverviewPage, type OverviewActions } from "./overview-page";
import type { Overview } from "./to-overview";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const written = (id: string, name: string, isNew = false) => ({ id, name, actor: "Cook", parts: [], needs: [], neededBy: [], isNew });
const toWrite = (id: string, name: string, dependents = 0, startHere = false) => ({ id, name, is: `${name}.`, dependents, startHere });

const overview: Overview = {
  app: "pantry",
  written: 4,
  toWrite: 5,
  newFlows: 0,
  areas: [
    {
      id: "list",
      name: "Grocery list",
      toWrite: ["Sort", "Print", "Scan", "Reorder"].map((name) => toWrite(name.toLowerCase(), name)),
      flows: [
        written("add-an-item", "Add an item to the list"),
        written("share", "Share the list with the household"),
        written("check-off", "Check off items in the store"),
      ],
    },
    { id: "account", name: "Account", toWrite: [], flows: [written("sign-up", "Sign up with an email")] },
    { id: "meals", name: "Meal plan", toWrite: [toWrite("plan-meals", "Plan the week’s meals", 1, true)], flows: [] },
  ],
  next: {
    flowsToWrite: [{ ...toWrite("plan-meals", "Plan the week’s meals", 1, true), area: "Meal plan" }],
    areasLeft: [{ area: "Grocery list", toWrite: 4 }],
  },
  links: [],
};

const now = Date.parse("2026-11-28T12:00:00Z");

function page({ shown = overview, feed = [] as Happening[], open = [] as string[], live = undefined as LiveWork | undefined } = {}) {
  const actions: OverviewActions = {
    openFlow: vi.fn(),
    openChanges: vi.fn(),
    toggleArea: vi.fn(),
    askToMap: vi.fn(),
    askToWrite: vi.fn(),
    checkInTerminal: vi.fn(),
  };
  const shownWith = (later: Happening[]) => (
    <OverviewPage overview={shown} feed={later} now={now} openAreas={new Set(open)} live={live} actions={actions} />
  );
  const rendered = render(shownWith(feed));
  // Shows the page again with what happened since.
  const happen = (later: Happening[]) => rendered.rerender(shownWith(later));
  return { ...rendered, actions, happen };
}

const saved: Happening = { text: "Saved the Flow “Plan the week’s meals”", source: "file", at: now };
const linked: Happening = { text: "Linked 2 Parts to “Plan the week’s meals”", source: "file", at: now };

// The text of an element, with a space between the texts of its elements, as the page shows them.
function text(element: Element | null): string {
  const walker = document.createTreeWalker(element!, NodeFilter.SHOW_TEXT);
  const pieces: string[] = [];
  while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? "");
  return pieces.join(" ").replace(/\s+/g, " ").trim();
}

describe("OverviewPage", () => {
  it("names the app and says how far the map has come", () => {
    page();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("pantry");
    expect(text(screen.getByText(/are written\./))).toBe("4 of 9 Flows are written. 5 more are waiting to be written.");
    expect(screen.getByRole("img", { name: "4 of 9 Flows written" }).children).toHaveLength(9);
  });

  it("shows in its bar the Flows new and not committed yet after the Flows committed", () => {
    page({ shown: { ...overview, newFlows: 1 } });
    const bar = screen.getByRole("img", { name: "4 of 9 Flows written, 1 new and not committed yet" });
    expect([...bar.children].map((segment) => segment.className)).toEqual([
      "written",
      "written",
      "written",
      "written new",
      ...Array(5).fill(""),
    ]);
  });

  it("says when no Flow is written yet", () => {
    page({ shown: { ...overview, written: 0, areas: [overview.areas[2]!] } });
    expect(text(screen.getByText(/No Flow is written yet/))).toBe("No Flow is written yet. 5 are waiting to be written.");
  });

  it("shows the app as a list, with no other view to choose", () => {
    page();
    expect(screen.queryByRole("group", { name: "How to show the Overview" })).toBeNull();
    expect(screen.getByRole("region", { name: "Your app, as a list" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Grocery list/ })).toBeTruthy();
  });

  it("says it is live, watching knowledge-base/", () => {
    page();
    expect(text(screen.getByRole("status"))).toBe("Live Watching knowledge-base/. Changes show up here the moment they are saved.");
  });

  it("says the agent is mapping now, and what it does", () => {
    page({ live: { waiting: false, text: "Reading the code behind Meal plan." } });
    expect(text(screen.getByRole("status"))).toBe("Mapping now Reading the code behind Meal plan.");
    expect(screen.getByRole("status").className).toBe("overview-status mapping");
  });

  it("says the agent waits for the Builder in the chat", () => {
    page({ live: { waiting: true, text: "The agent is waiting for you in the chat." } });
    expect(text(screen.getByRole("status"))).toBe("Waiting for you The agent is waiting for you in the chat.");
    const next = screen.getByRole("region", { name: "What to map next" });
    expect(within(next).getByText("The agent is waiting for you in the chat.")).toBeTruthy();
  });

  it("shows in blue the Area the agent works in, and the Flow to write it writes", () => {
    page({ open: ["meals"], live: { waiting: false, text: "Writing.", area: "meals", writing: "plan-meals" } });
    const area = screen.getByRole("button", { name: /^Meal plan/ });
    expect(text(area)).toContain("The agent is working here");
    expect(area.closest(".list-area")?.className).toBe("list-area working");
    const list = screen.getByRole("region", { name: "Your app, as a list" });
    expect(text(within(list).getByText("Plan the week’s meals").closest("li"))).toBe("Plan the week’s meals Start here Being written by the agent.");
    expect(text(screen.getByRole("button", { name: /^Grocery list/ }))).not.toContain("working here");
  });

  it("says the agent is mapping in the chat in place of the button, and offers the button again once it stops", () => {
    const { actions, rerender } = page();
    fireEvent.click(screen.getByRole("button", { name: "Map it with the agent" }));
    const live: LiveWork = { waiting: false, text: "Mapping." };
    const shown = (with_: LiveWork | undefined) => (
      <OverviewPage overview={overview} feed={[]} now={now} openAreas={new Set()} live={with_} actions={actions} />
    );
    rerender(shown(live));
    const next = screen.getByRole("region", { name: "What to map next" });
    expect(within(next).getByText("The agent is mapping in the chat.")).toBeTruthy();
    expect(within(next).queryByRole("button", { name: "Map it with the agent" })).toBeNull();
    rerender(shown(undefined));
    expect(within(next).getByRole("button", { name: "Map it with the agent" })).toBeTruthy();
  });

  it("shows open only the Areas it is given open, and opens one on a click", () => {
    const { actions } = page({ open: ["account"] });
    expect(screen.queryByRole("button", { name: /^Add an item to the list/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Grocery list/ }));
    expect(actions.toggleArea).toHaveBeenCalledWith("list");
    fireEvent.click(screen.getByRole("button", { name: /^Sign up with an email/ }));
    expect(actions.openFlow).toHaveBeenCalledWith("sign-up");
  });

  it("says what to map next: the Flow to write to start with, then what each Area has left", () => {
    page();
    const next = screen.getByRole("region", { name: "What to map next" });
    expect(within(next).getAllByRole("listitem").map(text)).toEqual([
      "Plan the week’s meals · Meal plan Start here: a written Flow already depends on it. Write it with the agent",
      "4 Flows · Grocery list Still to write.",
    ]);
    expect(text(next)).toContain("The agent uses the map-the-app skill. The terminal runs npx revelio-ai check .");
  });

  it("says how many written Flows depend on each Flow to write it names", () => {
    const flowsToWrite = [
      { ...toWrite("share", "Share the list", 3, true), area: "Grocery list" },
      { ...toWrite("plan-meals", "Plan the week’s meals", 1), area: "Meal plan" },
    ];
    page({ shown: { ...overview, next: { flowsToWrite, areasLeft: [] } } });
    const next = screen.getByRole("region", { name: "What to map next" });
    expect(within(next).getAllByRole("listitem").map(text)).toEqual([
      "Share the list · Grocery list Start here: 3 written Flows already depend on it. Write it with the agent",
      "Plan the week’s meals · Meal plan A written Flow already depends on it.",
    ]);
  });

  it("hands the mapping to the agent, then says so", () => {
    const { actions } = page();
    fireEvent.click(screen.getByRole("button", { name: "Map it with the agent" }));
    expect(actions.askToMap).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Map it with the agent" })).toBeNull();
    expect(screen.getByText("Handed to the agent: send it from the chat.")).toBeTruthy();
  });

  it("hands the Flow to write to start with to the agent, on its own", () => {
    const { actions } = page({ shown: { ...overview, next: { flowsToWrite: [{ ...toWrite("share", "Share the list", 3, true), area: "Grocery list" }, { ...toWrite("plan-meals", "Plan the week’s meals", 1), area: "Meal plan" }], areasLeft: [] } } });
    fireEvent.click(screen.getByRole("button", { name: "Write it with the agent" }));
    expect(actions.askToWrite).toHaveBeenCalledWith("Share the list");
    expect(screen.queryByRole("button", { name: "Write it with the agent" })).toBeNull();
  });

  it("checks the knowledge base in the terminal", () => {
    const { actions } = page();
    fireEvent.click(screen.getByRole("button", { name: "Check it in the terminal" }));
    expect(actions.checkInTerminal).toHaveBeenCalled();
  });

  it("has nothing to map once every Flow is written, and still checks it in the terminal", () => {
    page({ shown: { ...overview, toWrite: 0, areas: [overview.areas[1]!], next: { flowsToWrite: [], areasLeft: [] } } });
    const next = screen.getByRole("region", { name: "What to map next" });
    expect(within(next).getByText("Every Flow is written.")).toBeTruthy();
    expect(within(next).queryByRole("button", { name: "Map it with the agent" })).toBeNull();
    expect(within(next).getByRole("button", { name: "Check it in the terminal" })).toBeTruthy();
    expect(text(next)).toContain("The terminal runs npx revelio-ai check .");
    expect(text(next)).not.toContain("/map-the-app");
  });

  it("says nothing has happened since the view opened", () => {
    page();
    const feed = screen.getByRole("region", { name: /Happening now/ });
    expect(text(feed)).toBe(
      "Happening now watching knowledge-base/ Nothing has changed since you opened this view. When the agent or the terminal saves a Flow, it shows up here at once.",
    );
  });

  it("lists what happened, as given, with how long ago, five at most", () => {
    const feed: Happening[] = [
      { text: "Linked 2 Parts to “Plan the week’s meals”", source: "file", at: now - 1_000 },
      { text: "Saved the Flow “Plan the week’s meals”", source: "file", at: now - 12_000 },
      ...["One", "Two", "Three", "Four"].map((name) => ({ text: `Changed the Flow “${name}”`, source: "file" as const, at: now - 600_000 })),
    ];
    page({ feed });
    const items = within(screen.getByRole("region", { name: /Happening now/ })).getAllByRole("listitem").map(text);
    expect(items).toEqual([
      "Linked 2 Parts to “Plan the week’s meals” now",
      "Saved the Flow “Plan the week’s meals” 12s ago",
      "Changed the Flow “One” 10 min ago",
      "Changed the Flow “Two” 10 min ago",
      "Changed the Flow “Three” 10 min ago",
    ]);
  });

  it("marks each entry with where it comes from: a file, the chat or a terminal", () => {
    const feed: Happening[] = [
      { text: "npx revelio-ai check: Knowledge base check passed.", source: "terminal", at: now },
      { text: "The agent started mapping with /map-the-app", source: "agent", at: now },
      saved,
    ];
    page({ feed });
    const items = within(screen.getByRole("region", { name: /Happening now/ })).getAllByRole("listitem");
    expect(items.map((item) => item.querySelector("[role=img]")?.getAttribute("aria-label"))).toEqual(["In a terminal", "In the chat", "In knowledge-base/"]);
  });

  it("shows no toast for what the toast does not say, as the files the agent reads", () => {
    const { happen } = page();
    happen([{ text: "Reading README.md", source: "agent", at: now, toast: false }]);
    expect(screen.queryByRole("button", { name: /^Happening now:/ })).toBeNull();
  });

  it("shows a toast with what just happened, and takes the Builder to Happening now when clicked", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { happen } = page();
    expect(screen.queryByRole("button", { name: /^Happening now:/ })).toBeNull();

    happen([saved]);
    const toast = screen.getByRole("button", { name: /^Happening now:/ });
    expect(text(toast)).toBe("Happening now: Saved the Flow “Plan the week’s meals” See it");

    fireEvent.click(toast);
    const feed = screen.getByRole("region", { name: /Happening now/ });
    expect(scrolled.mock.contexts[0]).toBe(feed);
    expect(document.activeElement).toBe(feed);
    expect(screen.queryByRole("button", { name: /^Happening now:/ })).toBeNull();
  });

  it("says how many more things happened at once", () => {
    const { happen } = page();
    happen([linked, saved]);
    expect(text(screen.getByRole("button", { name: /^Happening now:/ }))).toBe(
      "Happening now: Linked 2 Parts to “Plan the week’s meals” and 1 more See it",
    );
  });

  it("shows no toast for what happened before the page opened", () => {
    page({ feed: [saved] });
    expect(screen.queryByRole("button", { name: /^Happening now:/ })).toBeNull();
  });

  it("takes the toast away after a few seconds", () => {
    vi.useFakeTimers();
    const { happen } = page();
    happen([saved]);
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByRole("button", { name: /^Happening now:/ })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1_500));
    expect(screen.queryByRole("button", { name: /^Happening now:/ })).toBeNull();
  });
});
