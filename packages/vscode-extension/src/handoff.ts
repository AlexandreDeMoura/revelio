// Hands a prompt to an agent from VS Code: says where it can go, and puts it there. The prompt is
// always copied first, in case nothing opens, and never sent.
import os from "node:os";
import * as vscode from "vscode";
import { findClaude } from "../../../src/view/agent-sessions.js";
import { findCodex } from "../../../src/view/agent-targets.js";
import {
  handedWords,
  handoffTargets,
  notOpenedWords,
  type HandoffKind,
  type HandoffTarget,
  type UnavailableTargets,
} from "../../../src/view/handoff.js";
import type { ExtensionMessage } from "./messages";

export const claudeCode = "anthropic.claude-code";
const codex = "openai.chatgpt";

// Where the Builder's last prompt went, in every window.
const LAST = "revelio.handoffTarget";

// Where a prompt cannot go from this window, and where the last one went.
export function handoffTargetsMessage(memory: vscode.Memento): Extract<ExtensionMessage, { type: "handoffTargets" }> {
  const unavailable: UnavailableTargets = {};
  if (!claudeCommand()) {
    unavailable.claudeTerm = {
      reason: "Revelio can’t find claude on this computer.",
      link: { label: "How to install it", url: "https://code.claude.com/docs/en/setup" },
    };
  }
  if (!findCodex(process.platform, process.env, os.homedir())) {
    unavailable.codexTerm = {
      reason: "Revelio can’t find codex on this computer.",
      link: { label: "How to install it", url: "https://developers.openai.com/codex/cli" },
    };
  }
  if (!vscode.extensions.getExtension(claudeCode)) unavailable.claudeExt = notInstalled(claudeCode);
  if (!vscode.extensions.getExtension(codex)) unavailable.codexExt = notInstalled(codex);
  const last = memory.get<string>(LAST);
  return { type: "handoffTargets", unavailable, last: handoffTargets.find((target) => target === last) ?? null };
}

const claudeCommand = () => findClaude(process.env, os.homedir(), undefined);

const notInstalled = (extension: string) => ({
  reason: "It isn’t installed in VS Code.",
  link: { label: "Install it", url: `${vscode.env.uriScheme}:extension/${extension}` },
});

// Puts the prompt where the Builder chose, and tells them what to do next. Answers where it went:
// "copy" when the target did not open, and null when the prompt is not copied either.
export async function handOff(
  appRoot: string,
  { target, kind, prompt }: { target: HandoffTarget; kind: HandoffKind; prompt: string },
  memory: vscode.Memento,
): Promise<HandoffTarget | null> {
  const copied = await vscode.env.clipboard.writeText(prompt).then(
    () => true,
    () => false,
  );
  // Claude Code gets the prompt typed in; the others only through the clipboard.
  const typedIn = target === "claudeTerm" || target === "claudeExt";
  if (!copied && !typedIn) {
    void vscode.window.showErrorMessage("Revelio couldn’t copy the prompt. Select it in the pop-up and copy it yourself.");
    return null;
  }
  if (target !== "copy" && !(await openTarget[target](prompt, appRoot).catch(() => false))) {
    if (!copied) {
      void vscode.window.showErrorMessage("Claude Code didn’t open, and Revelio couldn’t copy the prompt. Select it in the pop-up and copy it yourself.");
      return null;
    }
    void vscode.window.showWarningMessage(notOpenedWords(target, appRoot));
    return "copy";
  }
  await memory.update(LAST, target);
  void vscode.window.showInformationMessage(handedWords(kind, target));
  return target;
}

// Opens the agent, and says whether it opened.
const openTarget: Record<Exclude<HandoffTarget, "copy">, (prompt: string, appRoot: string) => Promise<boolean>> = {
  // `--prefill` types the prompt in without sending it. Claude Code runs without a shell, so the
  // prompt needs no quoting; VS Code must not run it again when the window reloads.
  claudeTerm: async (prompt, appRoot) => {
    const claude = claudeCommand();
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
