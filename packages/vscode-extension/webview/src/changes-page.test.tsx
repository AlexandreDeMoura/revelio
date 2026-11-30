// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { ChangesPage, type ChangesActions } from "./changes-page";
import type { Changes } from "./to-changes";

afterEach(cleanup);

const about = "Grocery list · done by a Cook";
const sha = "7c2e9a4".padEnd(40, "0");

const files = ["knowledge-base/flows/share.yaml", "knowledge-base/flows/gone.yaml"];
const changes: Changes = [{
  sha, short: "7c2e9a4", subject: "feat!: sync the list", ago: "5 hours ago", files,
  flows: [
    { id: "share", name: "Share the list with the household", about, available: true },
    { id: "gone", name: "gone.yaml", about: "Flow unavailable in this checkout", available: false },
  ],
}];

function page(shown: Changes | null | undefined) {
  const actions: { [Action in keyof ChangesActions]: Mock<ChangesActions[Action]> } = {
    openOverview: vi.fn(),
    openFlow: vi.fn(),
    checkByHand: vi.fn(),
    openCommit: vi.fn(),
  };
  render(<ChangesPage app="pantry" changes={shown} actions={actions} />);
  return actions;
}

const section = (name: string | RegExp) => screen.getByRole("listitem", { name });

describe("ChangesPage", () => {
  it("says where it is, and opens the Overview from the toolbar and from the app's name", () => {
    const actions = page(changes);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Changes");
    expect(screen.getByText("The latest 30 commits that changed a Flow file.")).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Where you are" })).getByText("Changes")).toBeTruthy();
    expect(screen.getByText("Changes", { selector: ".toolbar-link" }).getAttribute("aria-current")).toBe("page");

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "pantry" }));
    expect(actions.openOverview).toHaveBeenCalledTimes(2);
  });

  it("shows each commit that changed a Flow with its Flows, and opens the commit, a Flow, or its Check by hand", () => {
    const actions = page(changes);
    const commit = section(/feat!: sync the list/);
    expect(within(commit).getByText("5 hours ago · 2 Flows")).toBeTruthy();

    fireEvent.click(within(commit).getByRole("button", { name: "Open commit 7c2e9a4" }));
    fireEvent.click(within(commit).getByRole("button", { name: "Check by hand: Share the list with the household" }));
    fireEvent.click(within(commit).getByRole("button", { name: "Open Share the list with the household" }));

    expect(actions.openCommit).toHaveBeenCalledWith(sha, files);
    expect(screen.queryByRole("button", { name: "Open gone.yaml" })).toBeNull();
    expect(actions.checkByHand).toHaveBeenCalledWith("share");
    expect(actions.openFlow).toHaveBeenCalledWith("share");
  });

  it("explains an empty history", () => {
    page([]);
    expect(screen.getByText("No commit has changed a Flow file yet.")).toBeTruthy();
  });

  it("says it reads git until the extension has said, and when git could not be read", () => {
    page(undefined);
    expect(screen.getByText("Reading what git says…")).toBeTruthy();
    cleanup();
    page(null);
    expect(screen.getByText("Git could not be read, so no change can show here.")).toBeTruthy();
  });
});
