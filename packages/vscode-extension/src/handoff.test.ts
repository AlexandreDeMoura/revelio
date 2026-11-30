import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Memento } from "vscode";
import type { HandoffTarget } from "../../../src/view/handoff.js";
import { handOff, handoffTargetsMessage } from "./handoff";

const host = vi.hoisted(() => ({
  extensions: { getExtension: vi.fn() },
  env: { clipboard: { writeText: vi.fn() }, uriScheme: "vscode" },
  commands: { executeCommand: vi.fn() },
  window: { showInformationMessage: vi.fn(), showWarningMessage: vi.fn(), showErrorMessage: vi.fn(), createTerminal: vi.fn() },
}));
const computer = vi.hoisted(() => ({ findClaude: vi.fn(), findCodex: vi.fn() }));
vi.mock("vscode", () => host);
vi.mock("../../../src/view/agent-sessions.js", () => ({ findClaude: computer.findClaude }));
vi.mock("../../../src/view/agent-targets.js", () => ({ findCodex: computer.findCodex }));

const terminal = { show: vi.fn(), sendText: vi.fn() };
let kept: Record<string, unknown>;
const memory = {
  get: (key: string) => kept[key],
  update: async (key: string, value: unknown) => void (kept[key] = value),
} as unknown as Memento;

beforeEach(() => {
  vi.resetAllMocks();
  kept = {};
  host.env.clipboard.writeText.mockResolvedValue(undefined);
  host.commands.executeCommand.mockResolvedValue(undefined);
  host.window.createTerminal.mockReturnValue(terminal);
  computer.findClaude.mockReturnValue("/bin/claude");
});

const hand = (target: HandoffTarget, prompt = "/map-the-app") => handOff("/apps/pantry", { target, kind: "map", prompt }, memory);
const copied = () => host.env.clipboard.writeText.mock.calls.map(([text]) => text);

describe("handOff", () => {
  it("types the prompt in Claude Code, in a terminal of the app, and copies it too", async () => {
    const prompt = "I saw: “x”\n\n$HOME `a` 'b'";
    expect(await hand("claudeTerm", prompt)).toBe("claudeTerm");
    expect(host.window.createTerminal).toHaveBeenCalledWith({
      name: "Claude Code",
      cwd: "/apps/pantry",
      shellPath: "/bin/claude",
      shellArgs: ["--prefill", prompt],
      isTransient: true,
    });
    expect(terminal.show).toHaveBeenCalled();
    expect(terminal.sendText).not.toHaveBeenCalled();
    expect(copied()).toEqual([prompt]);
  });

  it("types the prompt in the Claude Code sidebar, and copies it too", async () => {
    expect(await hand("claudeExt")).toBe("claudeExt");
    expect(host.commands.executeCommand).toHaveBeenCalledWith("claude-vscode.sidebar.open", { prompt: "/map-the-app" });
    expect(copied()).toEqual(["/map-the-app"]);
  });

  it("starts Codex with an empty box in a terminal of the app, with the prompt to paste", async () => {
    expect(await hand("codexTerm", "$map-the-app")).toBe("codexTerm");
    expect(host.window.createTerminal).toHaveBeenCalledWith({ name: "Codex", cwd: "/apps/pantry" });
    expect(terminal.sendText.mock.calls).toEqual([["codex"]]);
    expect(copied()).toEqual(["$map-the-app"]);
  });

  it("opens the Codex sidebar, with the prompt to paste", async () => {
    expect(await hand("codexExt", "$map-the-app")).toBe("codexExt");
    expect(host.commands.executeCommand).toHaveBeenCalledWith("chatgpt.openSidebar");
    expect(copied()).toEqual(["$map-the-app"]);
  });

  it("only copies the prompt when asked to", async () => {
    expect(await hand("copy")).toBe("copy");
    expect(host.commands.executeCommand).not.toHaveBeenCalled();
    expect(host.window.createTerminal).not.toHaveBeenCalled();
    expect(host.window.showInformationMessage).toHaveBeenCalledWith("Copied: paste it into your agent and send it.");
  });

  it("says the prompt is copied when the target does not open, and does not remember that target", async () => {
    computer.findClaude.mockReturnValue(undefined);
    expect(await hand("claudeTerm")).toBe("copy");
    host.commands.executeCommand.mockRejectedValue(new Error("no such command"));
    expect(await hand("claudeExt")).toBe("copy");
    expect(await hand("codexExt")).toBe("copy");
    host.window.createTerminal.mockImplementation(() => {
      throw new Error("no");
    });
    expect(await hand("codexTerm")).toBe("copy");

    expect(host.window.showWarningMessage).toHaveBeenCalledTimes(4);
    expect(host.window.showWarningMessage).toHaveBeenCalledWith("Claude Code didn’t open in a terminal. The prompt is copied: run claude in /apps/pantry and paste it.");
    expect(handoffTargetsMessage(memory).last).toBeNull();
  });

  it("opens no Codex without the prompt to paste, but still types it in Claude Code", async () => {
    host.env.clipboard.writeText.mockRejectedValue(new Error("no clipboard"));
    expect(await hand("codexTerm")).toBeNull();
    expect(await hand("copy")).toBeNull();
    expect(host.window.createTerminal).not.toHaveBeenCalled();
    expect(await hand("claudeTerm")).toBe("claudeTerm");
    computer.findClaude.mockReturnValue(undefined);
    expect(await hand("claudeTerm")).toBeNull();
  });
});

describe("handoffTargetsMessage", () => {
  it("finds nothing missing, and says where the last prompt went", async () => {
    computer.findCodex.mockReturnValue("/bin/codex");
    host.extensions.getExtension.mockReturnValue({});
    await hand("codexExt");
    expect(handoffTargetsMessage(memory)).toEqual({ type: "handoffTargets", unavailable: {}, last: "codexExt" });
  });

  it("says why each target that is missing is, and how to get it", () => {
    computer.findClaude.mockReturnValue(undefined);
    const { unavailable, last } = handoffTargetsMessage(memory);
    expect(last).toBeNull();
    expect(unavailable.claudeTerm?.reason).toBe("Revelio can’t find claude on this computer.");
    expect(unavailable.claudeExt).toEqual({
      reason: "It isn’t installed in VS Code.",
      link: { label: "Install it", url: "vscode:extension/anthropic.claude-code" },
    });
    expect(unavailable.codexTerm?.reason).toBe("Revelio can’t find codex on this computer.");
    expect(unavailable.codexExt?.link?.url).toBe("vscode:extension/openai.chatgpt");
    expect(unavailable.copy).toBeUndefined();
  });
});
