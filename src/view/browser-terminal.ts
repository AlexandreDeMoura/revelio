// Open a local terminal on the checkout the server was started for. It runs nothing but this
// running copy of Revelio's Deterministic Check, or an agent with a prompt for the Builder to send.
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { commandMissing, terminalCommand, type TerminalTarget } from "./terminal-targets.js";

const run = promisify(execFile);
const noTerminal = "No desktop terminal was found on this computer.";

export async function openBrowserTerminal(root: string, check: boolean) {
  if (!check) return openTerminal(root);
  const command = [process.execPath, fileURLToPath(new URL("../../dist/cli.js", import.meta.url)), "check"];
  if (process.platform !== "darwin") return openTerminal(root, command);
  const script = [
    "on run argv",
    'set cmd to "cd " & quoted form of (item 1 of argv) & " && " & quoted form of (item 2 of argv) & " " & quoted form of (item 3 of argv) & " check"',
    'tell application "Terminal"',
    "activate",
    "do script cmd",
    "end tell",
    "end run",
  ].join("\n");
  await run("/usr/bin/osascript", ["-e", script, "--", root, ...command.slice(0, 2)]);
}

// Opens the agent on the app, with the prompt typed into Claude Code and not sent. Codex would send a
// prompt given on its command line, so it starts with an empty box. Throws what to tell the Builder.
export async function openAgentTerminal(root: string, home: string, target: TerminalTarget, prompt: string) {
  const command = terminalCommand(target, home);
  if (!command) throw new Error(commandMissing[target].reason);
  await openTerminal(root, target === "claudeTerm" ? [command, "--prefill", prompt] : [command]);
}

async function openTerminal(root: string, command?: string[]): Promise<void> {
  if (process.platform === "darwin") {
    const script = command && macScript(root, command);
    await run("/usr/bin/open", ["-a", "Terminal", script ?? root]).catch(() => {
      if (script) fs.rmSync(path.dirname(script), { recursive: true, force: true });
      throw new Error("Your computer couldn’t open a terminal.");
    });
    return;
  }
  if (process.platform === "win32") {
    const args = command ? ["powershell.exe", "-NoExit", "-EncodedCommand", powershell(command)] : [];
    await run("wt.exe", ["-d", root, ...args]).catch(() => {
      throw new Error(noTerminal);
    });
    return;
  }
  // The working directory and the command's words are separate arguments. Leave the shell open
  // after the command so the Builder can read its output.
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) throw new Error(noTerminal);
  const shell = ["sh", "-c", '"$@"; exec "${SHELL:-/bin/sh}"', "revelio", ...(command ?? [])];
  const terminals = [
    ["x-terminal-emulator", "-e"], ["gnome-terminal", "--"], ["konsole", "-e"], ["xterm", "-e"],
  ] as const;
  for (const [terminal, execute] of terminals) {
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(terminal, command ? [execute, ...shell] : [], { cwd: root, detached: true, stdio: "ignore" });
        child.once("error", reject);
        child.once("spawn", () => { child.unref(); resolve(); });
      });
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("Your computer couldn’t open a terminal.");
    }
  }
  throw new Error(noTerminal);
}

// Writes a file that Terminal runs: it runs the command in the folder, then leaves a shell there. A
// file takes a prompt of any length and any line breaks, and opening one asks for no permission to
// control Terminal. It holds the prompt, so only this user can read it and it removes itself.
export function macScript(root: string, command: string[]): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "revelio-"));
  const file = path.join(folder, "agent.command");
  const script = [
    "#!/bin/sh",
    `rm -rf ${quoted(folder)}`,
    `cd ${quoted(root)} || exit`,
    "clear",
    command.map(quoted).join(" "),
    'exec "${SHELL:-/bin/sh}"',
  ].join("\n");
  fs.writeFileSync(file, `${script}\n`, { mode: 0o700 });
  return file;
}

const quoted = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

// PowerShell takes curly single quotes as quotes too, and loses the double quotes it passes on.
function powershell(command: string[]): string {
  const words = command.map((word) => `'${word.replaceAll('"', '\\"').replace(/['‘’‚‛]/g, "$&$&")}'`);
  return Buffer.from(`& ${words.join(" ")}`, "utf16le").toString("base64");
}
