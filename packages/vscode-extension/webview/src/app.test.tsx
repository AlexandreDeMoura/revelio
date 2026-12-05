// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExtensionMessage, KnowledgeBase, WebviewMessage } from "../../src/messages";
import { App } from "./app";
import type { Host, Page } from "./host";
import { installDialog } from "./testing/dialog";

beforeAll(installDialog);
afterEach(cleanup);

// Stands in for the extension: records what the page sends, and sends it messages.
// `saved` is the page VS Code kept: a Flow by its id, or another page.
function fakeHost(saved?: string | Page) {
  const sent: WebviewMessage[] = [];
  const listeners = new Set<(message: ExtensionMessage) => void>();
  const kept: { page: Page } = {
    page: typeof saved === "string" ? { name: "flow", flow: saved } : (saved ?? { name: "overview" }),
  };
  const host: Host = {
    post: (message) => sent.push(message),
    savedPage: () => kept.page,
    savePage: (page) => (kept.page = page),
    onMessage: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const send = (message: ExtensionMessage) => act(() => listeners.forEach((listener) => listener(message)));
  return { host, sent, send, kept };
}

// The pop-up that hands a prompt to an agent, once the extension says where it can go: its title
// and the prompt. Cancelled after, so the test can go on.
function handoff(send: ReturnType<typeof fakeHost>["send"]) {
  send({ type: "handoffTargets", unavailable: {}, last: null });
  const dialog = screen.getByRole("dialog");
  const shown = {
    title: within(dialog).getByRole("heading").textContent,
    prompt: within(dialog).getByLabelText("The prompt Revelio will hand over").textContent,
  };
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  return shown;
}

const qa = { setup: [], steps: [] };
const flow = (name: string, area: string, more: Partial<NonNullable<KnowledgeBase["flows"][string]>> = {}) => ({
  name,
  area,
  actor: "cook",
  goal: `The goal of ${name}.`,
  trigger: "Something happens.",
  paths: [
    { id: "main", name: "Main path", outcome: "Done.", qa, steps: [{ id: "one", does: `Starts ${name}.`, parts: ["box"] }] },
  ],
  ...more,
});

const kb = (flows: KnowledgeBase["flows"]): KnowledgeBase => ({
  repo: { name: "pantry", root: "/apps/pantry" },
  actors: { cook: { name: "Cook", is: "Does the shopping." } },
  areas: { list: { name: "Grocery list", is: "The list." } },
  flows,
  parts: {
    box: { name: "Add item box", is: "Reads what the Cook types.", anchors: [{ label: "The box", at: "src/Box.tsx#Box", side: "screen" }] },
  },
});

const withQa = { id: "main", name: "Main path", outcome: "Done.", qa, steps: [{ id: "one", does: "Starts it." }] };
const twoQaSteps = {
  setup: [],
  steps: [
    { id: "open", do: "Open the list.", expect: "It opens." },
    { id: "close", do: "Close the list.", expect: "It closes." },
  ],
};

const twoFlows = kb({ "add-an-item": flow("Add an item", "list"), "remove-an-item": flow("Remove an item", "list") });
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("App", () => {
  it("keeps the Overview in place and reports only readable changes while a Flow is being written", () => {
    const { host, send, sent } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    const event = { v: 1 as const, checkout: "/apps/pantry", session: "s1", by: "agent" as const };
    const prompt = { ...event, event: "prompt" as const, at: new Date().toISOString(), skill: "write-a-flow" };
    send({ type: "activity", events: [prompt], sessions: { s1: "busy" }, mapping: null });
    const area = screen.getByRole("button", { name: /^Grocery list/ });
    fireEvent.click(area);
    document.documentElement.scrollTop = 265;
    const file = "knowledge-base/flows/add-an-item.yaml";
    const problems = [{ file, detail: "YAMLParseError: bad indentation" }];
    const updated = { ...twoFlows, flows: { ...twoFlows.flows, "remove-an-item": flow("Remove an item", "list", { goal: "Updated goal." }) } };
    send({ type: "knowledgeBase", knowledgeBase: updated, problems });

    expect(heading()).toBe("pantry");
    expect(area.getAttribute("aria-expanded")).toBe("true");
    expect(document.documentElement.scrollTop).toBe(265);
    expect(screen.getByText("The Knowledge base is being updated.")).toBeTruthy();
    expect(screen.queryByText(file)).toBeNull();
    const feed = within(screen.getByRole("region", { name: /Happening now/ }));
    expect(feed.getByText("Changed the Flow “Remove an item”")).toBeTruthy();
    expect(feed.queryByText(/Changed the Flow “Add an item”|Removed the Flow/)).toBeNull();

    send({ type: "activity", events: [prompt, { ...event, event: "stopped", at: new Date().toISOString() }], sessions: null, mapping: null });

    const details = screen.getByText("Technical details").closest("details");
    expect(screen.getByText(file)).toBeTruthy();
    expect(details?.open).toBe(false);
    expect(within(details!).getByText(/YAMLParseError/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Run the check in the terminal" }));
    expect(sent).toContainEqual({ type: "openTerminal", command: "npx revelio-ai check" });
    send({ type: "knowledgeBase", knowledgeBase: updated, problems: [] });
    expect(screen.queryByText(file)).toBeNull();
    expect(area.getAttribute("aria-expanded")).toBe("true");
    expect(document.documentElement.scrollTop).toBe(265);
  });

  it("keeps a saved Flow selected when it cannot be read at startup and lets the Builder find other Flows", () => {
    const { host, send, kept } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({
      type: "knowledgeBase",
      knowledgeBase: kb({ "remove-an-item": flow("Remove an item", "list") }),
      problems: [{ file: "knowledge-base/flows/add-an-item.yaml", detail: "This file is empty." }],
    });

    expect(screen.getByText("This Flow will open as soon as Revelio can read its file.")).toBeTruthy();
    expect(kept.page).toEqual({ name: "flow", flow: "add-an-item" });
    expect(screen.getByRole("button", { name: "Go to a Flow or Part" })).toBeTruthy();
    send({ type: "knowledgeBase", knowledgeBase: twoFlows, problems: [] });
    expect(heading()).toBe("Add an item");
  });

  it("names an unreadable file after a short grace period when there are no agent events", () => {
    vi.useFakeTimers();
    try {
      const { host, send } = fakeHost();
      render(<App host={host} />);
      const file = "knowledge-base/flows/broken.yaml";
      send({ type: "knowledgeBase", knowledgeBase: twoFlows, problems: [{ file, detail: "This file is empty." }] });
      expect(screen.getByText("The Knowledge base is being updated.")).toBeTruthy();

      act(() => vi.advanceTimersByTime(5_000));

      expect(screen.getByText(file)).toBeTruthy();
      expect(heading()).toBe("pantry");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the open Flow and its Manual QA Check when a refresh fails", () => {
    const { host, send } = fakeHost({ name: "flow", flow: "add-an-item", tab: "check" });
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: kb({ "add-an-item": flow("Add an item", "list", {
      paths: [{ ...withQa, qa: twoQaSteps }],
    }) }) });
    expect(screen.getByText("Open the list.")).toBeTruthy();

    send({ type: "error", message: "YAMLParseError: unexpected token" });

    expect(heading()).toBe("Add an item");
    expect(screen.getByText("Open the list.")).toBeTruthy();
    expect(screen.queryByText(/YAMLParseError/)).toBeNull();
  });

  it("recovers the same page when a malformed update slips through to rendering", () => {
    const { host, send } = fakeHost("add-an-item");
    const readable = { type: "knowledgeBase", knowledgeBase: twoFlows } as const;
    const malformed = structuredClone(readable);
    delete (malformed.knowledgeBase.flows["add-an-item"]!.paths[0] as Partial<typeof withQa>).steps;
    render(<App host={host} />, { onCaughtError: () => {} });
    send(readable);

    send(malformed);

    expect(screen.getByText("Revelio could not show this page.")).toBeTruthy();
    expect(screen.queryByText(/Cannot read properties/)).toBeNull();
    send(readable);
    expect(heading()).toBe("Add an item");
  });

  it("asks the extension for the knowledge base once it listens", () => {
    const { host, sent } = fakeHost();
    render(<App host={host} />);
    expect(sent).toContainEqual({ type: "ready" });
    expect(screen.getByText("Reading the knowledge base…")).toBeTruthy();
  });

  it("opens on the Overview, and opens a Flow from it", () => {
    const { host, send, kept } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    expect(heading()).toBe("pantry");

    fireEvent.click(screen.getByRole("button", { name: /^Grocery list/ }));
    fireEvent.click(screen.getByRole("button", { name: /Remove an item/ }));
    expect(heading()).toBe("Remove an item");
    expect(screen.getByText("The goal of Remove an item.")).toBeTruthy();
    expect(kept.page).toEqual({ name: "flow", flow: "remove-an-item" });
  });

  it("goes back to the Overview from a Flow page, by its button or the app's name", () => {
    const { host, send, kept } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(heading()).toBe("pantry");
    expect(kept.page).toEqual({ name: "overview" });

    fireEvent.click(screen.getByRole("button", { name: /^Grocery list/ }));
    fireEvent.click(screen.getByRole("button", { name: /Add an item/ }));
    fireEvent.click(screen.getByRole("button", { name: "pantry" }));
    expect(heading()).toBe("pantry");
  });

  it("shows the Overview when only Flows to write are named", () => {
    const { host, send } = fakeHost();
    const toWrite = kb({});
    toWrite.areas.list!.flows_to_write = { share: { name: "Share the list", is: "Gives it to the household." } };
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: toWrite });
    expect(heading()).toBe("pantry");
    expect(screen.getByText(/No Flow is written yet/)).toBeTruthy();
  });

  it("asks the agent to map the app, and checks the knowledge base in the terminal", () => {
    const { host, send, sent } = fakeHost();
    const toWrite = kb({ "add-an-item": flow("Add an item", "list") });
    toWrite.areas.list!.flows_to_write = { share: { name: "Share the list", is: "Gives it to the household." } };
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: toWrite });

    fireEvent.click(screen.getByRole("button", { name: "Map it with the agent" }));
    expect(handoff(send)).toEqual({ title: "Map the app with an agent", prompt: "/map-the-app" });
    // Cancelled, so it can still be handed over.
    expect(screen.getByRole("button", { name: "Map it with the agent" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check it in the terminal" }));

    expect(sent).toContainEqual({ type: "openTerminal", command: "npx revelio-ai check" });
  });

  it("says where the mapping was handed to", async () => {
    const { host, send } = fakeHost();
    const toWrite = kb({ "add-an-item": flow("Add an item", "list") });
    toWrite.areas.list!.flows_to_write = { share: { name: "Share the list", is: "Gives it to the household." } };
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: toWrite });

    fireEvent.click(screen.getByRole("button", { name: "Map it with the agent" }));
    send({ type: "handoffTargets", unavailable: {}, last: "codexTerm" });
    fireEvent.click(screen.getByRole("button", { name: "Open Codex and copy" }));
    send({ type: "handedOff", outcome: { opened: true, copied: true, app: "~/code/pantry" } });
    expect(screen.getByRole("dialog", { name: "Codex is starting in a terminal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Map it with the agent" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByText("Copied for Codex in the terminal: paste it there and press Enter.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the Flow page's keys out of the pop-up", () => {
    const { host, send } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    fireEvent.click(screen.getByRole("button", { name: "Add item box" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask the agent about this Part" }));
    send({ type: "handoffTargets", unavailable: {}, last: null });
    fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), { key: "c" });
    expect(screen.queryByText(/^Manual QA Check/)).toBeNull();
    handoff(send);
    fireEvent.keyDown(document.body, { key: "c" });
    expect(screen.getByText(/^Manual QA Check/)).toBeTruthy();
  });

  it("shows every Area closed at first, and keeps those the Builder opened while a Flow page shows", () => {
    const { host, send } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    const grocery = () => screen.getByRole("button", { name: /^Grocery list/ });
    expect(grocery().getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(grocery());
    fireEvent.click(screen.getByRole("button", { name: /^Add an item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(grocery().getAttribute("aria-expanded")).toBe("true");
  });

  it("lists what changed in the knowledge base since the view opened, the newest first, even after a Flow page", () => {
    const { host, send } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: kb({ "add-an-item": flow("Add an item", "list") }) });
    expect(screen.getByText(/Nothing has changed since you opened this view/)).toBeTruthy();

    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    const later = { ...twoFlows, flows: { ...twoFlows.flows, "add-an-item": flow("Add an item", "list", { goal: "Another goal." }) } };
    send({ type: "knowledgeBase", knowledgeBase: later });

    fireEvent.click(screen.getByRole("button", { name: /^Grocery list/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Remove an item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    const feed = within(screen.getByRole("region", { name: /Happening now/ })).getAllByRole("listitem");
    expect(feed.map((item) => item.querySelector(".feed-text")?.textContent)).toEqual([
      "Changed the Flow “Add an item”",
      "Linked 1 Part to “Remove an item”",
      "Saved the Flow “Remove an item”",
    ]);
  });

  it("says what the agent maps now, and lists what the agent and the terminal did since the view opened", () => {
    const { host, send } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    const event = { v: 1 as const, checkout: "/apps/pantry", session: "s1", by: "agent" as const };
    send({
      type: "activity",
      events: [
        { ...event, at: at(-3_600_000), event: "prompt", skill: "write-a-flow" },
        { ...event, at: at(1), event: "prompt", skill: "map-the-app" },
        { ...event, at: at(2), event: "progress", area: "Grocery list" },
        { v: 1, checkout: "/apps/pantry", by: "terminal", at: at(3), event: "check", passed: true, problems: 0 },
      ],
      sessions: { s1: "busy" },
      mapping: null,
    });

    expect(screen.getByRole("status").textContent).toBe("Mapping nowWorking on the Area “Grocery list”.");
    expect(screen.getByRole("button", { name: /^Grocery list/ }).textContent).toContain("The agent is working here");
    const feed = within(screen.getByRole("region", { name: /Happening now/ })).getAllByRole("listitem");
    expect(feed.map((item) => item.textContent?.replace(/(now|\d+s ago)$/, ""))).toEqual([
      "npx revelio-ai check: Knowledge base check passed.",
      "Working on the Area “Grocery list”",
      "The agent started mapping with /map-the-app",
    ]);

    send({ type: "activity", events: [], sessions: { s1: "idle" }, mapping: null });
    expect(screen.getByRole("status").textContent).toContain("Live");
  });

  it("moves to the next Flow and back", () => {
    const { host, send } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });

    expect((screen.getByRole("button", { name: "Previous Flow" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next Flow: Remove an item" }));
    expect(heading()).toBe("Remove an item");
    expect((screen.getByRole("button", { name: "Next Flow" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous Flow: Add an item" }));
    expect(heading()).toBe("Add an item");
  });

  it("stays on its Flow when the knowledge base is sent again, and shows what changed", () => {
    const { host, send } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    fireEvent.click(screen.getByRole("button", { name: "Next Flow: Remove an item" }));

    send({
      type: "knowledgeBase",
      knowledgeBase: kb({ "add-an-item": flow("Add an item", "list"), "remove-an-item": flow("Take an item off", "list") }),
    });
    expect(heading()).toBe("Take an item off");
  });

  it("goes back to the Overview when its Flow is gone", () => {
    const { host, send } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    fireEvent.click(screen.getByRole("button", { name: "Next Flow: Remove an item" }));

    send({ type: "knowledgeBase", knowledgeBase: kb({ "add-an-item": flow("Add an item", "list") }) });
    expect(heading()).toBe("pantry");
  });

  describe("with nothing mapped yet", () => {
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    const event = { v: 1 as const, checkout: "/apps/pantry", session: "s1", by: "agent" as const };
    const started = () => ({ ...event, at: at(1), event: "prompt" as const, skill: "map-the-app" });
    const areas = ["Grocery list", "Account"].map((name) => ({ name, state: "not gone into" }));
    const mapping = { areas, files: {} };
    const quiet = { type: "activity" as const, events: [], sessions: null, mapping: null };
    // Hands the prompt to map the app to `target`, then closes the pop-up.
    const handTo = async (send: ReturnType<typeof fakeHost>["send"], target: "claudeExt" | "codexTerm", go: string) => {
      fireEvent.click(screen.getByRole("button", { name: "Map it with the agent" }));
      send({ type: "handoffTargets", unavailable: {}, last: target });
      fireEvent.click(screen.getByRole("button", { name: go }));
      send({ type: "handedOff", outcome: { opened: true, copied: true, app: "~/code/pantry" } });
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      await screen.findByText(/to start mapping\.$/);
    };
    const feed = () =>
      within(screen.getByRole("region", { name: /Happening now/ }))
        .queryAllByRole("listitem")
        .map((item) => item.querySelector(".feed-text")?.textContent);

    it("says nothing is mapped, and hands the mapping to an agent", () => {
      const { host, send } = fakeHost("add-an-item");
      render(<App host={host} />);
      send({ type: "knowledgeBase", knowledgeBase: kb({}) });
      expect(heading()).toBe("pantry");
      expect(screen.getByText("Nothing is mapped yet.")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Map it with the agent" }));
      expect(handoff(send)).toEqual({ title: "Map the app with an agent", prompt: "/map-the-app" });
      expect(screen.getByRole("button", { name: "Map it with the agent" })).toBeTruthy();
    });

    it("opens Changes and comes back", () => {
      const { host, send } = fakeHost();
      render(<App host={host} />);
      send({ type: "knowledgeBase", knowledgeBase: kb({}) });
      fireEvent.click(screen.getByRole("button", { name: "Changes" }));
      fireEvent.click(screen.getByRole("button", { name: "Overview" }));
      expect(screen.getByText("Nothing is mapped yet.")).toBeTruthy();
    });

    it("follows the first mapping, from the handoff to the Areas found to the Overview", async () => {
      const { host, send } = fakeHost();
      render(<App host={host} />);
      send({ type: "knowledgeBase", knowledgeBase: kb({}) });
      send(quiet);
      await handTo(send, "claudeExt", "Open Claude Code");

      const events = [started(), { ...event, at: at(2), event: "read" as const, file: "src/app/page.tsx" }];
      send({ type: "activity", events, sessions: { s1: "busy" }, mapping: null });
      expect(screen.getByRole("status").textContent).toBe("Mapping nowReading src/app/page.tsx.");
      expect(screen.getByText(/^Claude Code is reading your code, in its sidebar\./)).toBeTruthy();
      expect(feed()).toEqual(["Reading src/app/page.tsx", "The agent started mapping with /map-the-app"]);

      // Back from Changes, it still knows where the agent is.
      fireEvent.click(screen.getByRole("button", { name: "Changes" }));
      fireEvent.click(screen.getByRole("button", { name: "Overview" }));
      const stopped = { ...event, at: at(3), event: "stopped" as const };
      send({ type: "activity", events: [...events, stopped], sessions: { s1: "idle" }, mapping });
      expect(screen.getByText("2 Areas found. No Flow is written yet.")).toBeTruthy();
      expect(screen.getByRole("status").textContent).toBe("Your turnPick the Area to start with in the Claude Code sidebar.");
      expect(feed()).toContain("Found 2 Areas: Grocery list, Account");
      expect(feed()).toContain("Saved knowledge-base/mapping-record.md");

      const listed = kb({});
      listed.areas.list!.flows_to_write = { share: { name: "Share the list", is: "Gives it to the household." } };
      send({ type: "knowledgeBase", knowledgeBase: listed });
      expect(screen.getByText(/1 is waiting to be written/)).toBeTruthy();
    });

    it("names no place when another agent than the one handed the prompt maps the app", async () => {
      const { host, send } = fakeHost();
      render(<App host={host} />);
      send({ type: "knowledgeBase", knowledgeBase: kb({}) });
      await handTo(send, "codexTerm", "Open Codex and copy");
      send({ type: "activity", events: [started()], sessions: { s1: "busy" }, mapping: null });
      expect(screen.getByText(/^The agent is reading your code\./)).toBeTruthy();
    });

    it("shows the step of one Area once the agent says which Area it works on", () => {
      const { host, send } = fakeHost();
      render(<App host={host} />);
      send({ type: "knowledgeBase", knowledgeBase: kb({}) });
      const events = [started(), { ...event, at: at(2), event: "progress" as const, area: "Account" }];
      send({ type: "activity", events, sessions: { s1: "busy" }, mapping });
      expect(screen.getByRole("status").textContent).toBe("Mapping nowWorking on the Area “Account”.");
      expect(screen.getByText("Now: the agent").closest("li")?.textContent).toContain("The agent writes its first Flows");
    });

    it("does not list as happening now the Areas found before the view opened", () => {
      const { host, send } = fakeHost();
      render(<App host={host} />);
      send({ type: "knowledgeBase", knowledgeBase: kb({}) });
      send({ ...quiet, mapping });
      expect(screen.getByText("2 Areas found. No Flow is written yet.")).toBeTruthy();
      expect(feed()).toEqual([]);
    });
  });

  it("asks for a folder when there is no workspace", () => {
    const { host, send, sent } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "noWorkspace" });
    expect(screen.getByText("Open your app's folder in VS Code to see its Knowledge base.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open a folder" }));
    expect(sent).toContainEqual({ type: "openFolder" });
  });

  it("runs the install in the terminal when the app has no Revelio", () => {
    const { host, send, sent } = fakeHost();
    render(<App host={host} />);
    send({ type: "installed", installed: false, packageFolders: [""] });
    send({ type: "knowledgeBase", knowledgeBase: kb({}) });
    fireEvent.click(screen.getByRole("button", { name: "Install it in the terminal" }));
    expect(sent).toContainEqual({ type: "openTerminal", command: "npm init revelio@latest" });
    send({ type: "installed", installed: true });
    expect(screen.getByRole("button", { name: "Map it with the agent" })).toBeTruthy();
  });

  it("runs the install in the folder the Builder picks when the app's folder has no package.json", () => {
    const { host, send, sent } = fakeHost();
    render(<App host={host} />);
    send({ type: "installed", installed: false, packageFolders: ["desktop", "web"] });
    send({ type: "knowledgeBase", knowledgeBase: kb({}) });
    fireEvent.click(screen.getByRole("button", { name: "Install it in web/" }));
    expect(sent).toContainEqual({ type: "openTerminal", command: "npm init revelio@latest", folder: "web" });
  });

  it("opens a terminal in the app's folder to add a package.json when no folder has one", () => {
    const { host, send, sent } = fakeHost();
    render(<App host={host} />);
    send({ type: "installed", installed: false, packageFolders: [] });
    send({ type: "knowledgeBase", knowledgeBase: kb({}) });
    fireEvent.click(screen.getByRole("button", { name: "Open a terminal here" }));
    expect(sent).toContainEqual({ type: "openTerminal" });
  });

  it("shows what git says of the Flow once the extension sends it", () => {
    const { host, send } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    expect(screen.queryByText(/Last changed in/)).toBeNull();

    send({
      type: "changes",
      flows: { "add-an-item": { uncommitted: false, last: { sha: "7c2e9a4b5d", subject: "Parse", date: new Date().toISOString(), files: ["src/Box.tsx"] } } },
      newFlows: [],
      recent: [],
    });
    expect(screen.getByTitle("Parse").textContent).toBe("7c2e9a4");
  });

  it("marks in the Overview the Flows git says are new, until git says they are committed", () => {
    const { host, send } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    fireEvent.click(screen.getByRole("button", { name: /^Grocery list/ }));
    const remove = () => screen.getByRole("button", { name: /^Remove an item/ });
    expect(remove().textContent).not.toContain("New · not committed");

    send({ type: "changes", flows: null, newFlows: ["remove-an-item"], recent: [] });
    expect(remove().textContent).toContain("New · not committed");
    expect(screen.getByRole("button", { name: /^Add an item/ }).textContent).not.toContain("New · not committed");

    send({ type: "changes", flows: null, newFlows: [], recent: [] });
    expect(remove().textContent).not.toContain("New · not committed");
  });

  it("asks the extension to open the Flow file, a place in the code, and the agent", () => {
    const { host, send, sent } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });

    fireEvent.click(screen.getByRole("button", { name: "Open the Flow file" }));
    fireEvent.click(screen.getByRole("button", { name: "Add item box" }));
    fireEvent.click(screen.getByRole("button", { name: /The box/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ask the agent about this Part" }));

    expect(sent).toContainEqual({ type: "openFlowFile", flow: "add-an-item" });
    expect(sent).toContainEqual({ type: "openAnchor", at: "src/Box.tsx#Box" });
    expect(handoff(send)).toEqual({
      title: "Ask an agent about “Add item box”",
      prompt: expect.stringContaining('the Part "Add item box"'),
    });
  });

  it("asks the extension to show what the commit that last changed the Flow changed in its files", () => {
    const { host, send, sent } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    send({
      type: "changes",
      flows: { "add-an-item": { uncommitted: false, last: { sha: "7c2e9a4b5d", subject: "Parse", date: new Date().toISOString(), files: ["src/Box.tsx"] } } },
      newFlows: [],
      recent: [],
    });

    fireEvent.click(screen.getByRole("button", { name: "7c2e9a4" }));

    expect(sent).toContainEqual({ type: "openCommit", sha: "7c2e9a4b5d", files: ["src/Box.tsx"] });
  });

  it("opens the Flow a precondition names", () => {
    const { host, send } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({
      type: "knowledgeBase",
      knowledgeBase: kb({
        "add-an-item": flow("Add an item", "list", { preconditions: [{ flow: "remove-an-item", so_that: "Room is made." }] }),
        "remove-an-item": flow("Remove an item", "list"),
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove an item" }));
    expect(heading()).toBe("Remove an item");
  });

  it("opens Changes from the toolbar of the Overview and of a Flow page, and goes back to the Overview", () => {
    const { host, send, kept } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });

    fireEvent.click(screen.getByRole("button", { name: "Changes" }));
    expect(heading()).toBe("Changes");
    expect(kept.page).toEqual({ name: "changes" });
    expect(screen.getByText("Reading what git says…")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(heading()).toBe("pantry");

    fireEvent.click(screen.getByRole("button", { name: /^Grocery list/ }));
    fireEvent.click(screen.getByRole("button", { name: /Add an item/ }));
    fireEvent.click(screen.getByRole("button", { name: "Changes" }));
    expect(heading()).toBe("Changes");
  });

  it("opens again on Changes when it showed Changes before VS Code reloaded the view", () => {
    const { host, send } = fakeHost({ name: "changes" });
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    expect(heading()).toBe("Changes");
  });

  it("shows in Changes what git says, and opens from it a commit and a Flow on Check by hand", () => {
    const files = ["knowledge-base/flows/remove-an-item.yaml", "knowledge-base/flows/add-an-item.yaml"];
    const { host, send, sent, kept } = fakeHost({ name: "changes" });
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    send({
      type: "changes",
      flows: { "add-an-item": { uncommitted: true }, "remove-an-item": { uncommitted: false } },
      newFlows: [],
      recent: [{ sha: "7c2e9a4b5d", subject: "Parse", date: new Date().toISOString(), files }],
    });

    fireEvent.click(screen.getByRole("button", { name: "Open commit 7c2e9a4" }));
    expect(sent).toContainEqual({ type: "openCommit", sha: "7c2e9a4b5d", files });
    expect(screen.queryByText("Your work not committed yet")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Check by hand: Add an item" }));
    expect(heading()).toBe("Add an item");
    expect(screen.getByRole("tab", { name: /Check by hand/ }).getAttribute("aria-selected")).toBe("true");
    expect(kept.page).toEqual({ name: "flow", flow: "add-an-item" });

    fireEvent.click(screen.getByRole("button", { name: "Changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Open Remove an item" }));
    expect(heading()).toBe("Remove an item");
    expect(screen.getByRole("tab", { name: /Read the Flow/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("opens again on the Flow it showed before VS Code reloaded the view", () => {
    const { host, send, kept } = fakeHost("remove-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    expect(heading()).toBe("Remove an item");

    fireEvent.click(screen.getByRole("button", { name: "Previous Flow: Add an item" }));
    expect(kept.page).toEqual({ name: "flow", flow: "add-an-item" });
  });

  it("shows the QA Results the extension sends, and records the one picked at once", () => {
    const { host, send, sent } = fakeHost("add-an-item");
    const checked = kb({ "add-an-item": flow("Add an item", "list", { paths: [{ ...withQa, qa: twoQaSteps }] }) });
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: checked });
    send({ type: "qaResults", results: { "add-an-item": { main: { open: { state: "passed", note: "", date: new Date().toISOString() } } } } });
    fireEvent.keyDown(document.body, { key: "c" });
    expect(screen.getByText("1 passed · 1 to check")).toBeTruthy();

    fireEvent.change(screen.getByRole("textbox", { name: "Note about what you saw" }), { target: { value: "Gone." } });
    fireEvent.click(screen.getByRole("button", { name: "Failed" }));

    expect(sent).toContainEqual({ type: "recordQaResult", flow: "add-an-item", path: "main", step: "close", state: "failed", note: "Gone." });
    expect(screen.getByText("Main path checked")).toBeTruthy();
    expect(screen.getByText("“Gone.”")).toBeTruthy();
  });

  it("asks the extension to save a note, start the path over, open a terminal, and the agent to fix a failed QA Step", () => {
    const { host, send, sent } = fakeHost("add-an-item");
    const checked = kb({ "add-an-item": flow("Add an item", "list", { paths: [{ ...withQa, qa: twoQaSteps }] }) });
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: checked });
    send({ type: "qaResults", results: { "add-an-item": { main: { open: { state: "failed", note: "", date: new Date().toISOString() } } } } });
    fireEvent.keyDown(document.body, { key: "c" });

    fireEvent.click(screen.getByRole("button", { name: "Open a terminal here" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask the agent to fix this" }));
    expect(handoff(send)).toEqual({
      title: "Ask an agent to fix a failed QA Step",
      prompt: expect.stringContaining("I did: Open the list."),
    });
    fireEvent.click(screen.getByRole("button", { name: "Open the list." }));
    const note = screen.getByRole("textbox", { name: "Note about what you saw" });
    fireEvent.change(note, { target: { value: "Empty." } });
    fireEvent.blur(note);
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));

    expect(sent).toContainEqual({ type: "openTerminal" });
    expect(sent).toContainEqual({ type: "noteQaResult", flow: "add-an-item", path: "main", step: "open", note: "Empty." });
    expect(sent).toContainEqual({ type: "resetQaResults", flow: "add-an-item", path: "main" });
    expect(screen.getByText("2 QA Steps to check")).toBeTruthy();
  });

  it("says results cannot be recorded when the extension says so", () => {
    const { host, send } = fakeHost("add-an-item");
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    send({ type: "qaResults", results: null });
    fireEvent.keyDown(document.body, { key: "c" });
    expect(screen.getByText("Results cannot be recorded yet: they need a git repo with at least one commit.")).toBeTruthy();
  });

  it("stays on the Variant it shows when the knowledge base is sent again", () => {
    const { host, send } = fakeHost("add-an-item");
    const withVariant = () =>
      kb({
        "add-an-item": flow("Add an item", "list", {
          paths: [
            { id: "main", name: "Main path", outcome: "Done.", qa, steps: [{ id: "one", does: "Starts it." }] },
            { id: "full", name: "The list is full", when: "It has 100 items.", outcome: "Refused.", divergesAt: 0, qa, steps: [{ id: "refused", sees: "A refusal." }] },
          ],
        }),
      });
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: withVariant() });
    fireEvent.click(screen.getByRole("button", { name: /^Choose a path/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "Choose a path" })).getByRole("button", { name: /The list is full/ }));

    send({ type: "knowledgeBase", knowledgeBase: withVariant() });
    expect(screen.getByText("A refusal.")).toBeTruthy();
  });

  it("goes to a Flow, or to a Part open on its Flow, from the search of any page", () => {
    const { host, send, kept } = fakeHost();
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: twoFlows });
    const search = (text: string) => {
      fireEvent.click(screen.getByRole("button", { name: "Go to a Flow or Part" }));
      fireEvent.change(screen.getByRole("combobox"), { target: { value: text } });
      fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    };

    search("remove");
    expect(heading()).toBe("Remove an item");
    expect(kept.page).toEqual({ name: "flow", flow: "remove-an-item" });

    search("item box");
    expect(heading()).toBe("Add an item");
    expect(screen.getByRole("button", { name: "Add item box" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Reads what the Cook types.")).toBeTruthy();
  });

  it("opens the other Flows of the app from the breadcrumb, and asks the agent to map what is still to write", () => {
    const { host, send } = fakeHost("add-an-item");
    const withToWrite = { ...twoFlows, areas: { list: { name: "Grocery list", is: "The list.", flows_to_write: { share: { name: "Share the list", is: "Shares it." } } } } };
    render(<App host={host} />);
    send({ type: "knowledgeBase", knowledgeBase: withToWrite });
    const where = () => screen.getByRole("navigation", { name: "Where you are" });

    fireEvent.click(within(where()).getByRole("button", { name: "Grocery list" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Areas of pantry" })).getByRole("button", { name: "Remove an item" }));
    expect(heading()).toBe("Remove an item");

    fireEvent.click(within(where()).getByRole("button", { name: "Remove an item" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Flows in Grocery list" })).getByRole("button", { name: "Write it with the agent" }));
    expect(handoff(send)).toEqual({
      title: "Write “Share the list” with an agent",
      prompt: "/map-the-app Write the Flow to write “Share the list”.",
    });
  });
});
