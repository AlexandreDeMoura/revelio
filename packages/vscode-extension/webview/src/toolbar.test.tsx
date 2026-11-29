// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchEntry } from "./to-navigation";
import { Toolbar } from "./toolbar";

afterEach(cleanup);

const entries: SearchEntry[] = [
  { kind: "flow", name: "Add an item to the list", where: "Grocery list", flow: "add-an-item" },
  { kind: "flow", name: "Sign up with an email", where: "Account", flow: "sign-up" },
  { kind: "part", name: "Add item box", where: "Add an item to the list", flow: "add-an-item", path: "main", step: 0, part: "box" },
  { kind: "part", name: "List sync", where: "Add an item to the list", flow: "add-an-item", path: "main", step: 0, part: "sync" },
];

function toolbar() {
  const open = vi.fn<(entry: SearchEntry) => void>();
  render(<Toolbar crumbs="pantry" onOverview={() => {}} onChanges={() => {}} search={{ entries, open }} />);
  return { open, button: screen.getByRole("button", { name: "Go to a Flow or Part" }) };
}

const dialog = () => screen.getByRole("dialog", { name: "Go to a Flow or Part" });
const box = () => within(dialog()).getByRole("combobox");
const options = () => within(dialog()).getAllByRole("option");
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });

describe("Go to a Flow or Part", () => {
  it("opens from the search button with the box focused, listing every Flow, then every Part", () => {
    const { button } = toolbar();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(box());
    expect(within(dialog()).getByText("Flows")).toBeTruthy();
    expect(within(dialog()).getByText("Parts")).toBeTruthy();
    expect(options().map((option) => option.textContent)).toEqual([
      "Add an item to the listGrocery list",
      "Sign up with an emailAccount",
      "Add item boxAdd an item to the list",
      "List syncAdd an item to the list",
    ]);
  });

  it("keeps only the names that have the text typed, and marks it", () => {
    toolbar();
    fireEvent.click(screen.getByRole("button", { name: "Go to a Flow or Part" }));
    type("item");
    expect(options()).toHaveLength(2);
    expect(within(options()[0]!).getByText("item").tagName).toBe("MARK");
    expect(within(dialog()).queryByText("Parts")).toBeTruthy();
    type("sync");
    expect(within(dialog()).queryByText("Flows")).toBeNull();
  });

  it("says so when no name has the text", () => {
    toolbar();
    fireEvent.click(screen.getByRole("button", { name: "Go to a Flow or Part" }));
    type("basket");
    expect(within(dialog()).getByText("No Flow or Part is called “basket”. It may still be waiting to be written.")).toBeTruthy();
  });

  it("opens the first found on Enter, then closes", () => {
    const { open } = toolbar();
    fireEvent.click(screen.getByRole("button", { name: "Go to a Flow or Part" }));
    type("sync");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(open).toHaveBeenCalledWith(entries[3]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves through what it found with the arrows, and marks the one Enter opens", () => {
    const { open } = toolbar();
    fireEvent.click(screen.getByRole("button", { name: "Go to a Flow or Part" }));
    expect(options()[0]!.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    expect(box().getAttribute("aria-activedescendant")).toBe(options()[1]!.id);
    expect(options()[1]!.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(open).toHaveBeenCalledWith(entries[1]);
  });

  it("opens what is clicked", () => {
    const { open } = toolbar();
    fireEvent.click(screen.getByRole("button", { name: "Go to a Flow or Part" }));
    fireEvent.click(options()[2]!);
    expect(open).toHaveBeenCalledWith(entries[2]);
  });

  it("closes on Escape, back on the search button, and opens again empty", () => {
    const { button } = toolbar();
    fireEvent.click(button);
    type("sync");
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect((box() as HTMLInputElement).value).toBe("");
  });

  it("closes on a click outside it", () => {
    toolbar();
    fireEvent.click(screen.getByRole("button", { name: "Go to a Flow or Part" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
