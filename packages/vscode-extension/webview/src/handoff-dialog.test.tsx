// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HandoffTarget, UnavailableTargets } from "../../../../src/view/handoff.js";
import type { ExtensionMessage, WebviewMessage } from "../../src/messages";
import { useHandoff, type HandoffRequest } from "./handoff-dialog";
import type { Handed, Host } from "./host";
import { installDialog } from "./testing/dialog";

beforeAll(installDialog);
afterEach(cleanup);

const map: HandoffRequest = { kind: "map", title: "Map the app with an agent", prompt: "/map-the-app" };
const part: HandoffRequest = { kind: "part", title: "Ask an agent about “Add item box”", prompt: "About the Part “Add item box”.\n\n" };

// Opens the pop-up on a request, and answers as the extension does.
function open(request: HandoffRequest, { unavailable = {}, last = null }: { unavailable?: UnavailableTargets; last?: HandoffTarget | null } = {}) {
  const sent: WebviewMessage[] = [];
  const listeners = new Set<(message: ExtensionMessage) => void>();
  const host: Host = {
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
    expect(handOffs(sent)).toEqual([{ type: "handOff", target: "codexTerm", kind: "map", prompt: "$map-the-app" }]);
  });

  it("asks which agent a copied prompt is for, when it names a skill", () => {
    const { sent } = open(map);
    fireEvent.click(radio("Copy the prompt"));
    expect(screen.getByText("Written for Claude Code")).toBeTruthy();
    expect(screen.getByText("Nothing opens: you choose where to paste it.")).toBeTruthy();
    fireEvent.click(radio("Codex"));
    expect(prompt()).toBe("$map-the-app");
    fireEvent.click(screen.getByRole("button", { name: "Copy the prompt" }));
    expect(handOffs(sent)).toEqual([{ type: "handOff", target: "copy", kind: "map", prompt: "$map-the-app" }]);
  });

  it("leaves a question about a Part unfinished, the same for every agent", () => {
    const { sent } = open(part);
    expect(prompt()).toBe(`${part.prompt}your question goes here`);
    expect(screen.getByText(/Unfinished on purpose/)).toBeTruthy();
    fireEvent.click(radio("Copy the prompt"));
    expect(screen.getByText("Same for every agent")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Codex" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy the prompt" }));
    expect(handOffs(sent)).toEqual([{ type: "handOff", target: "copy", kind: "part", prompt: part.prompt }]);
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

  it("hands over once, and closes when the prompt is there", async () => {
    const { sent, send, handed } = open(map);
    const go = screen.getByRole("button", { name: "Open Claude Code" });
    fireEvent.click(go);
    fireEvent.submit(go.closest("form")!);
    expect(handOffs(sent)).toHaveLength(1);
    expect(handed).not.toHaveBeenCalled();

    send({ type: "handedOff", to: "claudeExt" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith("claudeExt"));
  });

  it("stays open when the prompt could be neither opened nor copied", () => {
    const { sent, send } = open(map);
    fireEvent.click(screen.getByRole("button", { name: "Open Claude Code" }));
    send({ type: "handedOff", to: null });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Claude Code" }));
    expect(handOffs(sent)).toHaveLength(2);
  });

  it.each(["Cancel", "Close"])("hands nothing over on %s", async (name) => {
    const { sent, handed } = open(map);
    fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() => expect(handed).toHaveBeenCalledWith(false));
    expect(handOffs(sent)).toEqual([]);
  });
});
