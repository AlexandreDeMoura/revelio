// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { LiveWork } from "./activity";
import type { Happening } from "./happening-now";
import { HANDED_SHOWN_MS, type Handed } from "./host";
import { NothingMappedPage } from "./nothing-mapped-page";

afterEach(cleanup);

const now = Date.parse("2026-11-30T12:00:00Z");
const reading: LiveWork = { waiting: false, text: "Reading src/app/page.tsx." };
const asking: LiveWork = { waiting: true, text: "The agent is waiting for you in the chat." };
const found = ["Grocery list", "Account", "Meal plan"];

type Shown = {
  installed?: boolean;
  packageFolders?: string[];
  areas?: string[];
  live?: LiveWork;
  areaPicked?: boolean;
  handedTo?: Handed;
  feed?: Happening[];
};

function page(shown: Shown = {}, askToMap = vi.fn(async (): Promise<Handed> => "claudeExt")) {
  const actions = { openChanges: vi.fn(), askToMap, install: vi.fn(), openTerminal: vi.fn() };
  const shownWith = ({ installed, packageFolders, areas = [], live, areaPicked = false, handedTo = false, feed = [] }: Shown) => (
    <NothingMappedPage
      app="pantry"
      installed={installed}
      packageFolders={packageFolders}
      areas={areas}
      live={live}
      areaPicked={areaPicked}
      handedTo={handedTo}
      feed={feed}
      now={now}
      actions={actions}
    />
  );
  const rendered = render(shownWith(shown));
  return { actions, show: (later: Shown) => rendered.rerender(shownWith(later)) };
}

const mapButton = () => screen.queryByRole("button", { name: "Map it with the agent" });
const steps = () => within(screen.getByRole("region", { name: "How it goes" })).getAllByRole("listitem");
// The tag of each step of How it goes, if it has one.
const tags = () => steps().map((step) => step.querySelector(".how-tag")?.textContent);
const current = () => steps().findIndex((step) => step.getAttribute("aria-current") === "step");

describe("NothingMappedPage, before the mapping", () => {
  it("names the app, says nothing is mapped, and offers to map it", () => {
    const { actions } = page();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("pantry");
    expect(screen.getByText("Nothing is mapped yet.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Map pantry with an agent" })).toBeTruthy();
    expect(screen.getByText("Works with Claude Code or Codex. You read the prompt and send it yourself.")).toBeTruthy();
    fireEvent.click(mapButton()!);
    expect(actions.askToMap).toHaveBeenCalledOnce();
  });

  it("says how the mapping goes, with no step under way", () => {
    page();
    expect(steps().map((step) => step.querySelector(".how-title")?.textContent)).toEqual([
      "The agent reads your code",
      "You pick an Area",
      "The agent writes its first Flows",
    ]);
    expect(tags()).toEqual([undefined, undefined, undefined]);
    expect(current()).toBe(-1);
  });

  it("takes the Builder to how mapping works", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    page();
    fireEvent.click(screen.getByRole("button", { name: "How mapping works" }));
    expect(scrolled).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "How it goes" }));
  });

  it("says where the Areas will show, and lists nothing happening", () => {
    page();
    expect(screen.getByRole("region", { name: "Areas" }).textContent).toContain("None yet");
    expect(screen.queryByRole("region", { name: /Happening now/ })).toBeNull();
  });

  it("opens Changes from the toolbar, where the Overview is the page shown", () => {
    const { actions } = page();
    expect(screen.queryByRole("button", { name: "Overview" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Changes" }));
    expect(actions.openChanges).toHaveBeenCalledOnce();
  });
});

describe("NothingMappedPage, in an app without Revelio", () => {
  const installButton = () => screen.queryByRole("button", { name: "Install it in the terminal" });

  it("offers to install Revelio before it offers to map the app", () => {
    const { actions } = page({ installed: false });
    expect(screen.getByRole("region", { name: "Install Revelio in pantry" })).toBeTruthy();
    expect(mapButton()).toBeNull();
    fireEvent.click(installButton()!);
    expect(actions.install).toHaveBeenCalledOnce();
  });

  it("offers to map the app once Revelio is installed", () => {
    const { show } = page({ installed: false });
    show({ installed: true });
    expect(installButton()).toBeNull();
    expect(mapButton()).toBeTruthy();
  });

  it("says the install runs npm init revelio@latest in the app's folder", () => {
    page({ installed: false });
    expect(screen.getByRole("region", { name: "Install Revelio in pantry" }).textContent).toContain(
      "Runs npm init revelio@latest in this folder.",
    );
  });

  it("offers to install in each folder of the app with a package.json when its own folder has none", () => {
    const { actions } = page({ installed: false, packageFolders: ["apps/web", "desktop"] });
    const card = screen.getByRole("region", { name: "Install Revelio in pantry" });
    expect(card.textContent).toContain("pantry has no package.json in this folder.");
    expect(installButton()).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Install it in / }).map((button) => button.textContent)).toEqual([
      "Install it in apps/web/",
      "Install it in desktop/",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Install it in desktop/" }));
    expect(actions.install).toHaveBeenCalledWith("desktop");
    expect(mapButton()).toBeNull();
  });

  it("asks for a package.json when no folder of the app has one", () => {
    const { actions } = page({ installed: false, packageFolders: [] });
    const card = screen.getByRole("region", { name: "Install Revelio in pantry" });
    expect(card.textContent).toContain("pantry has no package.json.");
    expect(card.textContent).toContain("npm init -y");
    expect(screen.queryByRole("button", { name: /^Install it/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open a terminal here" }));
    expect(actions.openTerminal).toHaveBeenCalledOnce();
    expect(actions.install).not.toHaveBeenCalled();
  });

  it("follows the mapping when an agent maps the app all the same", () => {
    page({ installed: false, live: reading });
    expect(installButton()).toBeNull();
    expect(screen.getByRole("heading", { name: "Mapping now" })).toBeTruthy();
  });
});

describe("NothingMappedPage, once the prompt is handed over", () => {
  it.each<[Handed, string]>([
    ["claudeTerm", "Typed into Claude Code in the terminal: press Enter there to start mapping."],
    ["claudeExt", "Typed into the Claude Code sidebar: send it from there to start mapping."],
    ["codexTerm", "Copied for Codex in the terminal: paste it there and press Enter to start mapping."],
    ["codexExt", "Copied for the Codex sidebar: paste it there and send it to start mapping."],
    ["copy", "Copied: paste it into your agent and send it to start mapping."],
    [true, "Handed to the agent: send it from the chat to start mapping."],
  ])("says where the prompt is in place of the button: %s", async (to, words) => {
    page({}, vi.fn(async () => to));
    fireEvent.click(mapButton()!);
    expect(await screen.findByText(words)).toBeTruthy();
    expect(mapButton()).toBeNull();
  });

  it("offers the button again after a few seconds", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    page();
    fireEvent.click(mapButton()!);
    await act(async () => {});
    expect(screen.getByText(/to start mapping\.$/)).toBeTruthy();
    act(() => void vi.advanceTimersByTime(HANDED_SHOWN_MS));
    expect(screen.queryByText(/to start mapping\.$/)).toBeNull();
    expect(mapButton()).toBeTruthy();
  });

  it("keeps the button when the Builder cancels", async () => {
    const asked = Promise.resolve<Handed>(false);
    page({}, vi.fn(() => asked));
    fireEvent.click(mapButton()!);
    await asked;
    expect(mapButton()).toBeTruthy();
  });

  it("offers the button again when the agent stops before it found an Area", async () => {
    const { show } = page();
    fireEvent.click(mapButton()!);
    await screen.findByText(/to start mapping\.$/);
    show({ live: reading, handedTo: "claudeExt" });
    show({ handedTo: "claudeExt" });
    expect(mapButton()).toBeTruthy();
  });
});

describe("NothingMappedPage, while the agent reads the code", () => {
  it("says the agent is mapping now, and what it does", () => {
    page({ live: reading });
    expect(screen.getByText("Mapping has started. Nothing is written yet.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Mapping nowReading src/app/page.tsx.");
    expect(screen.getByText("The agent is reading your code. You can keep working: this page updates by itself.")).toBeTruthy();
    expect(mapButton()).toBeNull();
    expect(tags()).toEqual(["Now: the agent", undefined, undefined]);
    expect(current()).toBe(0);
  });

  it.each<[Handed, string]>([
    ["claudeTerm", "Claude Code is reading your code, in the terminal."],
    ["claudeExt", "Claude Code is reading your code, in its sidebar."],
    ["codexTerm", "Codex is reading your code, in the terminal."],
    ["codexExt", "Codex is reading your code, in its sidebar."],
    ["copy", "The agent is reading your code."],
    [true, "The agent is reading your code."],
  ])("names the agent the prompt went to: %s", (handedTo, words) => {
    page({ live: reading, handedTo });
    expect(screen.getByText(`${words} You can keep working: this page updates by itself.`)).toBeTruthy();
  });

  it("says the agent waits for the Builder", () => {
    page({ live: asking });
    expect(screen.getByRole("status").textContent).toBe("Waiting for youThe agent is waiting for you in the chat.");
    expect(tags()).toEqual(["Now: your turn", undefined, undefined]);
  });

  it("lists what is happening, and still says where the Areas will show", () => {
    page({ live: reading, feed: [{ text: "Reading src/app/page.tsx", source: "agent", at: now - 12_000 }] });
    const feed = within(screen.getByRole("region", { name: /Happening now/ })).getAllByRole("listitem");
    expect(feed.map((item) => item.textContent)).toEqual(["Reading src/app/page.tsx12s ago"]);
    expect(screen.getByRole("region", { name: "Areas" })).toBeTruthy();
  });
});

describe("NothingMappedPage, once the agent found Areas", () => {
  it("lists the Areas for the Builder to pick from, where the agent is", () => {
    page({ areas: found, handedTo: "claudeExt" });
    expect(screen.getByText("3 Areas found. No Flow is written yet.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Your turnPick the Area to start with in the Claude Code sidebar.");
    expect(
      screen.getByText(
        "The agent found 3 Areas: the regions of your app you’d name in conversation. Pick the one to start with in the Claude Code sidebar, and correct any that reads wrong: the agent then writes the first Flows.",
      ),
    ).toBeTruthy();
    const areas = within(screen.getByRole("list", { name: "Areas found" })).getAllByRole("listitem");
    expect(areas.map((area) => area.textContent)).toEqual(found.map((name) => `${name}No Flow listed yet`));
    expect(tags()).toEqual(["Done", "Now: your turn", undefined]);
    expect(current()).toBe(1);
    expect(screen.queryByRole("region", { name: "Areas" })).toBeNull();
    expect(screen.getByRole("region", { name: /Happening now/ })).toBeTruthy();
  });

  it.each<[Handed, string]>([
    ["claudeTerm", "Claude Code, in the terminal"],
    ["codexTerm", "Codex, in the terminal"],
    ["codexExt", "the Codex sidebar"],
    ["copy", "your agent"],
    [true, "your agent"],
    [false, "your agent"],
  ])("says where to pick one: %s", (handedTo, where) => {
    page({ areas: found, handedTo });
    expect(screen.getByRole("status").textContent).toBe(`Your turnPick the Area to start with in ${where}.`);
  });

  it("says one Area as one", () => {
    page({ areas: ["Grocery list"] });
    expect(screen.getByText("1 Area found. No Flow is written yet.")).toBeTruthy();
    expect(screen.getByText(/^The agent found 1 Area: a region of your app you’d name in conversation\. Say yes to it in your agent/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Your turnSay yes to the Area in your agent.");
  });

  it("does not say it is the Builder's turn while the agent works on the Areas", () => {
    page({ areas: found, live: { waiting: false, text: "Working on the Area “Account”." } });
    expect(screen.getByRole("status").textContent).toBe("Mapping nowWorking on the Area “Account”.");
    expect(screen.queryByText(/Pick the one to start with/)).toBeNull();
    expect(tags()).toEqual(["Done", "Now: the agent", undefined]);
  });

  it("says the agent works on one Area once it has picked it up", () => {
    page({ areas: found, live: { waiting: false, text: "Working on the Area “Account”." }, areaPicked: true });
    expect(tags()).toEqual(["Done", "Done", "Now: the agent"]);
    expect(current()).toBe(2);
  });
});
