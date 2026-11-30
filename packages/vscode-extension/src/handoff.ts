// Hands a prompt to an agent from VS Code: says where it can go, and puts it there. The prompt is
// always copied first, in case nothing opens, and never sent.
import os from "node:os";
import * as vscode from "vscode";
import {
  handoffTargets,
  type HandoffOutcome,
  type HandoffTarget,
  type UnavailableTargets,
} from "../../../src/view/handoff.js";
import { fromHome, terminalCommand, unavailableTerminals } from "../../../src/view/terminal-targets.js";
import type { ExtensionMessage } from "./messages";

export const claudeCode = "anthropic.claude-code";
const codex = "openai.chatgpt";

// Where the Builder's last prompt went, in every window.
const LAST = "revelio.handoffTarget";

// Where a prompt cannot go from this window, and where the last one went.
export function handoffTargetsMessage(memory: vscode.Memento): Extract<ExtensionMessage, { type: "handoffTargets" }> {
  const unavailable: UnavailableTargets = unavailableTerminals(os.homedir());
  if (!vscode.extensions.getExtension(claudeCode)) unavailable.claudeExt = notInstalled(claudeCode);
  if (!vscode.extensions.getExtension(codex)) unavailable.codexExt = notInstalled(codex);
  const last = memory.get<string>(LAST);
  return { type: "handoffTargets", unavailable, last: handoffTargets.find((target) => target === last) ?? null };
}

const notInstalled = (extension: string) => ({
  reason: "It isn’t installed in VS Code.",
  link: { label: "Install it", url: `${vscode.env.uriScheme}:extension/${extension}` },
});

// Puts the prompt where the Builder chose, and says how that went, which the pop-up shows.
export async function handOff(
  appRoot: string,
  { target, prompt }: { target: HandoffTarget; prompt: string },
  memory: vscode.Memento,
): Promise<HandoffOutcome> {
  const copied = await copyPrompt(prompt);
  // Claude Code gets the prompt typed in; the others only through the clipboard.
  const typedIn = target === "claudeTerm" || target === "claudeExt";
  const nothingToOpen = target === "copy" || (!copied && !typedIn);
  const opened = nothingToOpen ? null : await openTarget[target](prompt, appRoot).catch(() => false);
  if (opened || (target === "copy" && copied)) {
    // The prompt is there, remembered or not.
    await memory.update(LAST, target).then(undefined, () => {});
  }
  return { opened, copied, app: fromHome(appRoot, os.homedir()) };
}

// Copies the prompt, and says whether it is.
export async function copyPrompt(prompt: string): Promise<boolean> {
  return vscode.env.clipboard.writeText(prompt).then(
    () => true,
    () => false,
  );
}

// Opens the agent, and says whether it opened.
const openTarget: Record<Exclude<HandoffTarget, "copy">, (prompt: string, appRoot: string) => Promise<boolean>> = {
  // `--prefill` types the prompt in without sending it. Claude Code runs without a shell, so the
  // prompt needs no quoting; VS Code must not run it again when the window reloads.
  claudeTerm: async (prompt, appRoot) => {
    const claude = terminalCommand("claudeTerm", os.homedir());
    if (!claude) return false;
    const terminal = vscode.window.createTerminal({
      name: "Claude Code",
      cwd: appRoot,
      shellPath: claude,
      shellArgs: ["--prefill", prompt],
      isTransient: true,
    });
    terminal.show();
    return true;
  },
  // Its `vscode://` link only opens tabs in the editor, over the app's code. A Claude Code too old
  // for the argument opens its sidebar without the prompt, which is copied.
  claudeExt: async (prompt) => {
    await vscode.commands.executeCommand("claude-vscode.sidebar.open", { prompt });
    return true;
  },
  // Codex would send a prompt given on its command line, so it starts with an empty box.
  codexTerm: async (_, appRoot) => {
    const terminal = vscode.window.createTerminal({ name: "Codex", cwd: appRoot });
    terminal.show();
    terminal.sendText("codex");
    return true;
  },
  codexExt: async () => {
    await vscode.commands.executeCommand("chatgpt.openSidebar");
    return true;
  },
};
