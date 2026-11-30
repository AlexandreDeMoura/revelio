import { beforeEach, expect, it, vi } from "vitest";
import { askAgent } from "./actions";

const host = vi.hoisted(() => ({
  extensions: { getExtension: vi.fn() },
  env: { clipboard: { writeText: vi.fn() }, openExternal: vi.fn(), uriScheme: "vscode" },
  commands: { executeCommand: vi.fn() },
  window: { showInformationMessage: vi.fn() },
  Uri: { from: vi.fn(uri => uri) },
}));
vi.mock("vscode", () => host);
beforeEach(() => vi.resetAllMocks());

it("opens the Codex sidebar with the named Flow prompt ready to paste", async () => {
  host.extensions.getExtension.mockImplementation(id => id === "openai.chatgpt");
  await askAgent('/map-the-app Write the Flow to write “Share a list”.');
  expect(host.env.clipboard.writeText).toHaveBeenCalledWith('$map-the-app Write the Flow to write “Share a list”.');
  expect(host.commands.executeCommand).toHaveBeenCalledWith("chatgpt.openSidebar");
  expect(host.env.openExternal).not.toHaveBeenCalled();
});

it("opens Claude Code with its slash command when selected alongside Codex", async () => {
  host.extensions.getExtension.mockReturnValue(true);
  host.window.showInformationMessage.mockResolvedValue("Claude Code");
  host.env.openExternal.mockResolvedValue(true);
  await askAgent("/map-the-app");
  expect(host.env.openExternal).toHaveBeenCalledWith(expect.objectContaining({
    authority: "anthropic.claude-code", query: "prompt=%2Fmap-the-app",
  }));
  expect(host.commands.executeCommand).not.toHaveBeenCalled();
});
