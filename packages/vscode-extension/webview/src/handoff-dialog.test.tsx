// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HandoffOutcome, HandoffTarget, UnavailableTargets, ViewKind } from "../../../../src/view/handoff.js";
import type { ExtensionMessage, WebviewMessage } from "../../src/messages";
import { useHandoff, type HandoffRequest } from "./handoff-dialog";
import type { Handed, Host } from "./host";
import { installDialog } from "./testing/dialog";

beforeAll(installDialog);
afterEach(cleanup);

const map: HandoffRequest = { kind: "map", title: "Map the app with an agent", prompt: "/map-the-app" };
const part: HandoffRequest = { kind: "part", title: "Ask an agent about “Add item box”", prompt: "About the Part “Add item box”.\n\n" };

const opened = { type: "handedOff", outcome: { opened: true, copied: true, app: "~/code/pantry" } } satisfies ExtensionMessage;

// Opens the pop-up on a request, and answers as the host does.
type Says = { unavailable?: UnavailableTargets; last?: HandoffTarget | null; view?: ViewKind };
function open(request: HandoffRequest, { unavailable = {}, last = null, view }: Says = {}) {
  const sent: WebviewMessage[] = [];
  const listeners = new Set<(message: ExtensionMessage) => void>();
  const host: Host = {
    view,
    post: (message) => sent.push(message),
    savedPage: () => ({ name: "overview" }),
    savePage: () => {},
    onMessage: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const send = (message: ExtensionMessage) => act(() => listeners.forEach((listener) => listener(message)));
  const handed = vi.fn<(to: Handed) => void>();
  function Page() {
    const { askAgent, dialog } = useHandoff(host);
    return (
      <>
        <button onClick={() => void askAgent(request).then(handed)}>Ask</button>
        {dialog}
      </>
    );
  }
  render(<StrictMode><Page /></StrictMode>);
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  expect(sent).toContainEqual({ type: "readHandoffTargets" });
  send({ type: "handoffTargets", unavailable, last });
  return { sent, send, handed };
}

const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const prompt = () => screen.getByLabelText("The prompt Revelio will hand over").textContent;
const handOffs = (sent: WebviewMessage[]) => sent.filter((message) => message.type === "handOff");

describe("the pop-up", () => {
  it("shows the prompt and the places it can go, with the Claude Code extension chosen at first", () => {
    open(map);
    expect(screen.getByRole("dialog", { name: "Map the app with an agent" })).toBeTruthy();
    expect(prompt()).toBe("/map-the-app");
    expect(screen.getByText("As Claude Code will get it")).toBeTruthy();
    const places = within(screen.getByRole("group", { name: "Where should it go?" })).getAllByRole<HTMLInputElement>("radio");
    expect(places.map((place) => place.getAttribute("aria-label"))).toEqual([
      "Claude Code in a terminal",
      "Claude Code VS Code extension",
      "Codex in a terminal",
      "Codex VS Code extension",
      "Copy the prompt",
    ]);
    expect(radio("Claude Code VS Code extension").checked).toBe(true);
    expect(document.activeElement).toBe(radio("Claude Code VS Code extension"));
    expect(screen.queryByText("Last used")).toBeNull();
  });

  it("chooses where the last prompt went", () => {
    open(map, { last: "claudeTerm" });
    expect(radio("Claude Code in a terminal").checked).toBe(true);
    expect(screen.getByText("Last used")).toBeTruthy();
  });

  it("writes the prompt for Codex when it goes to Codex, and hands over what it shows", () => {
    const { sent } = open(map);
    fireEvent.click(radio("Codex in a terminal"));
    expect(prompt()).toBe("$map-the-app");
    expect(screen.getByText("As Codex will get it")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Codex and copy" }));
    expect(handOffs(sent)).toEqual([{ type: "handOff", target: "codexTerm", prompt: "$map-the-app" }]);
  });

  it("asks which agent a copied prompt is for, when it names a skill", () => {
    const { sent } = open(map);
    fireEvent.click(radio("Copy the prompt"));
    expect(screen.getByText("Written for Claude Code")).toBeTruthy();
    expect(screen.getByText("Nothing opens: you choose where to paste it.")).toBeTruthy();
    fireEvent.click(radio("Codex"));
    expect(prompt()).toBe("$map-the-app");
    fireEvent.click(screen.getByRole("button", { name: "Copy the prompt" }));
    expect(handOffs(sent)).toEqual([{ type: "handOff", target: "copy", prompt: "$map-the-app" }]);
  });

  it("leaves a question about a Part unfinished, the same for every agent", () => {
    const { sent } = open(part);
    expect(prompt()).toBe(`${part.prompt}your question goes here`);
    expect(screen.getByText(/Unfinished on purpose/)).toBeTruthy();
    fireEvent.click(radio("Copy the prompt"));
    expect(screen.getByText("Same for every agent")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Codex" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy the prompt" }));
    expect(handOffs(sent)).toEqual([{ type: "handOff", target: "copy", prompt: part.prompt }]);
  });

  it("shows a target that is missing as unavailable, with why, and chooses another", () => {
    const { send } = open(map, {
      last: "claudeExt",
      unavailable: { claudeExt: { reason: "It isn’t installed in VS Code.", link: { label: "Install it", url: "vscode:extension/anthropic.claude-code" } } },
    });
    expect(radio("Claude Code VS Code extension").disabled).toBe(true);
    expect(screen.getByText("Unavailable")).toBeTruthy();
    expect(screen.getByText(/It isn’t installed in VS Code/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Install it" }).getAttribute("href")).toBe("vscode:extension/anthropic.claude-code");
    expect(radio("Claude Code in a terminal").checked).toBe(true);

    send({ type: "handoffTargets", unavailable: {}, last: "claudeExt" });
    expect(radio("Claude Code VS Code extension").checked).toBe(true);
  });

  it("hands over once, and stays open until the agent is", () => {
    const { sent, send, handed } = open(map);
    const go = screen.getByRole("button", { name: "Open Claude Code" });
    fireEvent.click(go);
    fireEvent.submit(go.closest("form")!);
    expect(handOffs(sent)).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Map the app with an agent" })).toBeTruthy();

    send(opened);
    expect(screen.getByRole("dialog", { name: "Claude Code is open in the sidebar" })).toBeTruthy();
    expect(handed).not.toHaveBeenCalled();
  });

  it.each(["Cancel", "Close"])("hands nothing over on %s", async (name) => {
    const { sent, handed } = open(map);
    fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith(false));
    expect(handOffs(sent)).toEqual([]);
  });
});

describe("after the handoff", () => {
  // Opens the pop-up, and hands the request over to a target.
  function handOver(request: HandoffRequest, target: HandoffTarget, outcome: HandoffOutcome, view?: ViewKind) {
    const shown = open(request, { last: target, view });
    fireEvent.submit(document.querySelector("form")!);
    shown.send({ type: "handedOff", outcome });
    return shown;
  }
  const steps = () => screen.getAllByRole("listitem").map((step) => step.textContent);
  const button = (name: string) => screen.getByRole("button", { name });

  it.each<[HandoffTarget, string, string[], string | null]>([
    [
      "claudeTerm",
      "Claude Code is open in a terminal",
      ["Go to the “Claude Code” terminal. The prompt is typed in.", "Read the prompt.", "Press Enter there to send it."],
      "Nothing opened? The prompt is copied too: run claude in ~/code/pantry and paste it.",
    ],
    [
      "claudeExt",
      "Claude Code is open in the sidebar",
      ["Go to the Claude Code sidebar. The prompt is typed in.", "Read the prompt.", "Send it from the sidebar."],
      "Nothing opened? The prompt is copied too: open Claude Code in VS Code and paste it.",
    ],
    [
      "codexTerm",
      "Codex is starting in a terminal",
      [
        "Go to the “Codex” terminal and wait for Codex’s box.",
        "Paste the prompt. Its line breaks stay as they are: nothing is sent yet.",
        "Read the prompt.",
        "Press Enter to send it.",
      ],
      "No terminal? The prompt is copied: run codex in ~/code/pantry and paste it.",
    ],
    [
      "codexExt",
      "The Codex sidebar is open",
      ["Click in Codex’s box in the sidebar.", "Paste the prompt.", "Read the prompt.", "Send it from Codex."],
      "No sidebar? Run “Codex: Open Codex Sidebar” from the Command Palette, then paste.",
    ],
    ["copy", "The prompt is copied", ["Go to your agent.", "Paste the prompt.", "Read the prompt.", "Send it."], null],
  ])("says what to do next when it went to %s", async (target, title, whatNext, fallback) => {
    const { handed } = handOver(map, target, { ...opened.outcome, opened: target === "copy" ? null : true });
    expect(screen.getByRole("dialog", { name: title })).toBeTruthy();
    expect(screen.getByText("Nothing is sent until you send it.")).toBeTruthy();
    expect(steps().map((step) => step!.replace(/^\d/, ""))).toEqual(whatNext);
    expect(screen.queryByRole("status")?.textContent ?? null).toBe(fallback);

    fireEvent.click(button("Done"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith(target));
  });

  it("asks to finish a question, and to read what failed", () => {
    handOver(part, "claudeExt", opened.outcome);
    expect(screen.getByText("Nothing is sent: your question isn’t finished yet.")).toBeTruthy();
    expect(screen.getByText("Write your question at the end of the prompt.")).toBeTruthy();
    cleanup();
    handOver({ kind: "qa", title: "Ask an agent to fix a failed QA Step", prompt: "I did: x" }, "claudeExt", opened.outcome);
    expect(screen.getByText("Read the prompt: it has what you did, expected and saw.")).toBeTruthy();
  });

  it("counts as handed over when the Builder closes it", async () => {
    const { handed } = handOver(map, "claudeTerm", opened.outcome);
    fireEvent.click(button("Close"));
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith("claudeTerm"));
  });

  it("copies the prompt again", () => {
    const { sent, send } = handOver(map, "codexTerm", opened.outcome);
    fireEvent.click(button("Copy again"));
    expect(sent).toContainEqual({ type: "copyPrompt", prompt: "$map-the-app" });
    send({ type: "promptCopied", copied: true });
    expect(button("Copied")).toBeTruthy();
  });

  it("shows the prompt to copy by hand when only the copy failed", () => {
    const { send } = handOver(map, "claudeExt", { ...opened.outcome, copied: false });
    expect(screen.getByRole("dialog", { name: "Claude Code is open in the sidebar" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Revelio couldn’t copy the prompt. If nothing opened, select it below and copy it yourself.");
    expect(screen.getByLabelText("The prompt").textContent).toBe("/map-the-app");
    fireEvent.click(button("Copy again"));
    send({ type: "promptCopied", copied: true });
    expect(screen.queryByLabelText("The prompt")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/^Nothing opened\? The prompt is copied too/);
  });

  it.each<[HandoffTarget, string, string, string]>([
    ["claudeTerm", "Claude Code didn’t open", "VS Code couldn’t start claude.", "The prompt is copied: run claude in ~/code/pantry and paste it."],
    ["claudeExt", "Claude Code didn’t open in VS Code", "VS Code couldn’t open its sidebar.", "The prompt is copied: open Claude Code in VS Code and paste it."],
    ["codexTerm", "Revelio couldn’t open a terminal", "VS Code couldn’t start codex.", "The prompt is copied: open a terminal in ~/code/pantry, run codex and paste it."],
    ["codexExt", "The Codex sidebar didn’t open", "VS Code couldn’t open it.", "The prompt is copied: open Codex from VS Code’s sidebar and paste it."],
  ])("says what to do with the copied prompt when %s does not open", async (target, title, why, how) => {
    const { handed } = handOver(map, target, { ...opened.outcome, opened: false });
    expect(screen.getByRole("dialog", { name: title })).toBeTruthy();
    expect(screen.getByText(why)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(how);
    expect(screen.getByLabelText("The prompt").textContent).toBe(target.startsWith("codex") ? "$map-the-app" : "/map-the-app");
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();

    fireEvent.click(button("Close"));
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith("copy"));
  });

  it("says to copy the prompt by hand when the agent did not open and it is not copied", async () => {
    const { handed } = handOver(map, "claudeTerm", { ...opened.outcome, opened: false, copied: false });
    expect(screen.getByRole("dialog", { name: "Claude Code didn’t open" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Revelio couldn’t copy the prompt either. Select it below and copy it yourself.");
    fireEvent.click(button("Close"));
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith(false));
  });

  it.each<HandoffTarget>(["copy", "codexTerm"])("says the prompt could not be copied, and that it is once it is, for %s", (target) => {
    const { send } = handOver(map, target, { ...opened.outcome, opened: null, copied: false });
    expect(screen.getByRole("dialog", { name: "Revelio couldn’t copy the prompt" })).toBeTruthy();
    expect(screen.getByText("VS Code didn’t allow the clipboard.")).toBeTruthy();
    fireEvent.click(button("Copy again"));
    send({ type: "promptCopied", copied: true });
    expect(screen.getByRole("dialog", { name: "The prompt is copied" })).toBeTruthy();
  });

  it("goes back to choose another place, and hands over there", async () => {
    const { sent, send, handed } = handOver(map, "claudeExt", { ...opened.outcome, opened: false });
    fireEvent.click(button("Choose another place"));
    expect(screen.getByRole("dialog", { name: "Map the app with an agent" })).toBeTruthy();
    expect(radio("Claude Code VS Code extension").checked).toBe(true);
    expect(document.activeElement).toBe(radio("Claude Code VS Code extension"));
    fireEvent.click(radio("Codex VS Code extension"));
    fireEvent.click(button("Copy and open Codex"));
    expect(handOffs(sent)).toHaveLength(2);
    send(opened);
    fireEvent.click(button("Done"));
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith("codexExt"));
  });

  it("hands nothing over when the Builder cancels after choosing again", async () => {
    const { handed } = handOver(map, "claudeExt", { ...opened.outcome, opened: false });
    fireEvent.click(button("Choose another place"));
    fireEvent.click(button("Cancel"));
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith(false));
  });

  it("keeps what it says when a place becomes unavailable", () => {
    const { send } = handOver(map, "claudeExt", opened.outcome);
    send({ type: "handoffTargets", unavailable: { claudeExt: { reason: "It isn’t installed in VS Code." } }, last: "claudeExt" });
    expect(screen.getByRole("dialog", { name: "Claude Code is open in the sidebar" })).toBeTruthy();
  });

  it("takes the focus only when the view has it, so it stays in the agent", () => {
    const focused = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    handOver(map, "claudeTerm", opened.outcome);
    expect(document.activeElement).not.toBe(button("Done"));
    cleanup();
    focused.mockReturnValue(true);
    handOver(map, "copy", { ...opened.outcome, opened: null });
    expect(document.activeElement).toBe(button("Done"));
    focused.mockRestore();
  });

  it.each<[HandoffTarget, string, string[], string]>([
    [
      "claudeTerm",
      "Claude Code is open in a new terminal window",
      ["Go to the new terminal window. The prompt is typed in.", "Read the prompt.", "Press Enter there to send it."],
      "Nothing opened? The prompt is copied too: run claude in ~/code/pantry and paste it.",
    ],
    [
      "codexTerm",
      "Codex is starting in a terminal",
      [
        "Go to the new terminal window and wait for Codex’s box.",
        "Paste the prompt. Its line breaks stay as they are: nothing is sent yet.",
        "Read the prompt.",
        "Press Enter to send it.",
      ],
      "No terminal? The prompt is copied: run codex in ~/code/pantry and paste it.",
    ],
  ])("says what to do next from the browser: %s", (target, title, whatNext, fallback) => {
    handOver(map, target, opened.outcome, "browser");
    expect(screen.getByRole("dialog", { name: title })).toBeTruthy();
    expect(steps().map((step) => step!.replace(/^\d/, ""))).toEqual(whatNext);
    expect(screen.getByRole("status").textContent).toBe(fallback);
  });

  it("says why nothing opened from the browser", () => {
    const why = "No desktop terminal was found on this computer.";
    handOver(map, "codexTerm", { ...opened.outcome, opened: false, why }, "browser");
    expect(screen.getByRole("dialog", { name: "Revelio couldn’t open a terminal" })).toBeTruthy();
    expect(screen.getByText(why)).toBeTruthy();
    cleanup();
    handOver(map, "copy", { ...opened.outcome, opened: null, copied: false }, "browser");
    expect(screen.getByText("The browser didn’t allow the clipboard.")).toBeTruthy();
  });
});

describe("the pop-up in the browser", () => {
  const names = () =>
    within(screen.getByRole("group", { name: "Where should it go?" })).getAllByRole("radio").map((place) => place.getAttribute("aria-label"));

  it("offers a terminal or a copy, and no VS Code extension", () => {
    open(map, { view: "browser" });
    expect(names()).toEqual(["Claude Code in a terminal", "Codex in a terminal", "Copy the prompt"]);
    expect(radio("Claude Code in a terminal").checked).toBe(true);
    expect(screen.getByText("Opens a new terminal window with the prompt typed in.")).toBeTruthy();
    expect(screen.getByText("Opens a terminal window running Codex and copies the prompt for you to paste.")).toBeTruthy();
  });

  it("chooses a place it offers when the terminals are unavailable", () => {
    const missing = { reason: "Revelio can’t find it." };
    open(map, { view: "browser", unavailable: { claudeTerm: missing, codexTerm: missing } });
    expect(radio("Copy the prompt").checked).toBe(true);
  });
});
