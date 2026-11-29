// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { ChangesPage, type ChangesActions } from "./changes-page";
import type { Changes } from "./to-changes";

afterEach(cleanup);

const about = "Grocery list · done by a Cook";
const sha = "7c2e9a4".padEnd(40, "0");

const changes: Changes = {
  uncommitted: [
    { id: "add", name: "Add an item to the list", about, because: [{ file: "src/list/AddItemBox.tsx", parts: ["Add item box"] }] },
  ],
  groups: [
    {
      kind: "quiet",
      when: "Today",
      commits: [
        { sha: "e94d1c7".padEnd(40, "1"), short: "e94d1c7", subject: "chore: release 1.4.0" },
        { sha: "b51f0e2".padEnd(40, "2"), short: "b51f0e2", subject: "chore: update dependencies" },
      ],
    },
    {
      kind: "commit",
      sha,
      short: "7c2e9a4",
      subject: "feat!: sync the list over websockets instead of polling",
      ago: "5 hours ago",
      files: ["src/sync.ts"],
      flows: [
        { id: "share", name: "Share the list with the household", about },
        { id: "add", name: "Add an item to the list", about },
      ],
    },
  ],
  commits: 3,
};

function page(shown: Changes | null | undefined) {
  const actions: { [Action in keyof ChangesActions]: Mock<ChangesActions[Action]> } = {
    openOverview: vi.fn(),
    openFlow: vi.fn(),
    checkByHand: vi.fn(),
    openCommit: vi.fn(),
    openUncommitted: vi.fn(),
  };
  render(<ChangesPage app="pantry" changes={shown} actions={actions} />);
  return actions;
}

const section = (name: string | RegExp) => screen.getByRole("listitem", { name });

describe("ChangesPage", () => {
  it("says where it is, and opens the Overview from the toolbar and from the app's name", () => {
    const actions = page(changes);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Changes");
    expect(screen.getByText("Which Flows changed, newest first.")).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Where you are" })).getByText("Changes")).toBeTruthy();
    expect(screen.getByText("Changes", { selector: ".toolbar-link" }).getAttribute("aria-current")).toBe("page");

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "pantry" }));
    expect(actions.openOverview).toHaveBeenCalledTimes(2);
  });

  it("says what it reads: the work not committed, then the last commits", () => {
    page(changes);
    expect(screen.getByText("Your work not committed, then the last 3 commits")).toBeTruthy();
  });

  it("lists first the Flows the work not committed changed, with why, and offers to check them by hand", () => {
    const actions = page(changes);
    const work = section(/Your work not committed yet/);
    expect(within(work).getByText("1 Flow")).toBeTruthy();
    expect(within(work).getByText("Updates each time you save")).toBeTruthy();
    expect(work.textContent).toContain("Because the code of its Part Add item box changed in src/list/AddItemBox.tsx");

    fireEvent.click(within(work).getByRole("button", { name: "Show what changed in src/list/AddItemBox.tsx" }));
    fireEvent.click(within(work).getByRole("button", { name: "Check it by hand: Add an item to the list" }));
    fireEvent.click(within(work).getByRole("button", { name: "Open Add an item to the list" }));

    expect(actions.openUncommitted).toHaveBeenCalledWith("src/list/AddItemBox.tsx");
    expect(actions.checkByHand).toHaveBeenCalledWith("add");
    expect(actions.openFlow).toHaveBeenCalledWith("add");
  });

  it("says when the work not committed changed no Flow", () => {
    page({ ...changes, uncommitted: [] });
    const work = section(/Your work not committed yet/);
    expect(within(work).getByText("no Flow")).toBeTruthy();
    expect(within(work).getByText("Nothing you changed touches a Flow so far.")).toBeTruthy();
  });

  it("shows each commit that changed a Flow with its Flows, and opens the commit, a Flow, or its Check by hand", () => {
    const actions = page(changes);
    const commit = section(/feat!: sync the list/);
    expect(within(commit).getByText("5 hours ago · 2 Flows")).toBeTruthy();

    fireEvent.click(within(commit).getByRole("button", { name: "Open commit 7c2e9a4" }));
    fireEvent.click(within(commit).getByRole("button", { name: "Check by hand: Share the list with the household" }));
    fireEvent.click(within(commit).getByRole("button", { name: "Open Share the list with the household" }));

    expect(actions.openCommit).toHaveBeenCalledWith(sha, ["src/sync.ts"]);
    expect(actions.checkByHand).toHaveBeenCalledWith("share");
    expect(actions.openFlow).toHaveBeenCalledWith("share");
  });

  it("folds the commits that changed no Flow, and shows them when asked", () => {
    const actions = page(changes);
    const quiet = section(/2 commits changed no Flow/);
    expect(within(quiet).getByText("Today")).toBeTruthy();
    expect(within(quiet).getByText("chore: release 1.4.0 · chore: update dependencies")).toBeTruthy();
    expect(within(quiet).queryByRole("button", { name: "Open commit e94d1c7" })).toBeNull();

    fireEvent.click(within(quiet).getByRole("button", { name: "Show" }));
    expect(within(quiet).getByRole("button", { name: "Hide" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(quiet).getByRole("button", { name: "Open commit e94d1c7" }));
    expect(actions.openCommit).toHaveBeenCalledWith("e94d1c7".padEnd(40, "1"), []);

    fireEvent.click(within(quiet).getByRole("button", { name: "Hide" }));
    expect(within(quiet).queryByRole("button", { name: "Open commit e94d1c7" })).toBeNull();
  });

  it("says what counts as a change, with a link to the guide", () => {
    page(changes);
    expect(screen.getByText("What counts as a change.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "More in the guide" }).getAttribute("href")).toMatch(/^https:\/\//);
  });

  it("says when the folder has no commit yet, as outside a git repo", () => {
    page({ uncommitted: [], groups: [], commits: 0 });
    expect(screen.getByText("This folder has no commit yet.")).toBeTruthy();
    expect(screen.getByText("Your work not committed")).toBeTruthy();
  });

  it("says it reads git until the extension has said, and when git could not be read", () => {
    page(undefined);
    expect(screen.getByText("Reading what git says…")).toBeTruthy();
    cleanup();
    page(null);
    expect(screen.getByText("Git could not be read, so no change can show here.")).toBeTruthy();
  });
});
