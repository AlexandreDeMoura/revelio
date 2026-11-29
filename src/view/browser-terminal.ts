// Open a local terminal on the checkout the server was started for. The only command
// the page can request is this running copy of Revelio's Deterministic Check.
import { execFile, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function openBrowserTerminal(root: string, check: boolean) {
  const cli = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
  if (process.platform === "darwin") {
    if (!check) return void await run("/usr/bin/open", ["-a", "Terminal", root]);
    const script = [
      "on run argv",
      'set cmd to "cd " & quoted form of (item 1 of argv) & " && " & quoted form of (item 2 of argv) & " " & quoted form of (item 3 of argv) & " check"',
      'tell application "Terminal"',
      "activate",
      "do script cmd",
      "end tell",
      "end run",
    ].join("\n");
    return void await run("/usr/bin/osascript", ["-e", script, "--", root, process.execPath, cli]);
  }
  if (process.platform === "win32") {
    const ps = (value: string) => "'" + value.replaceAll("'", "''") + "'";
    const command = `& ${ps(process.execPath)} ${ps(cli)} check`;
    return void await run("wt.exe", ["-d", root, ...(check
      ? ["powershell.exe", "-NoExit", "-EncodedCommand", Buffer.from(command, "utf16le").toString("base64")]
      : [])]);
  }
  // The working directory and executable paths are separate arguments. Leave the shell open
  // after a check so the Builder can read its output.
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) throw new Error("No desktop terminal is available.");
  const shell = ["sh", "-c", '"$1" "$2" check; exec "${SHELL:-/bin/sh}"', "revelio", process.execPath, cli];
  const terminals = [
    ["x-terminal-emulator", "-e"], ["gnome-terminal", "--"], ["konsole", "-e"], ["xterm", "-e"],
  ] as const;
  for (const [terminal, execute] of terminals) {
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(terminal, check ? [execute, ...shell] : [], { cwd: root, detached: true, stdio: "ignore" });
        child.once("error", reject);
        child.once("spawn", () => { child.unref(); resolve(); });
      });
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  throw new Error("No desktop terminal is available.");
}
