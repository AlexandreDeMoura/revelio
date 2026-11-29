// Asks Claude Code how its sessions of the app are: busy, waiting or idle. `claude agents --json`
// is Claude Code's documented way to read it from outside, and it knows what no hook says: that
// the Builder pressed Esc, or closed the window.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { SessionStatus } from "./messages.js";

// How long one answer may take, in ms. It takes about a tenth of a second.
const TIMEOUT_MS = 4_000;

// Each session that runs under `appRoot`, by its id, or undefined when Claude Code cannot say:
// it is not installed, or too old to know the command.
export function readAgentSessions(claude: string, appRoot: string): Promise<Record<string, SessionStatus> | undefined> {
  return new Promise((resolve) => {
    execFile(claude, ["agents", "--json", "--cwd", appRoot], { cwd: appRoot, timeout: TIMEOUT_MS }, (error, stdout) =>
      resolve(error ? undefined : agentSessions(stdout)),
    );
  });
}

// What `claude agents --json` printed, by session id. A session with no status has no process
// left, so it is idle; a status Revelio does not know yet is taken as busy.
export function agentSessions(json: string): Record<string, SessionStatus> | undefined {
  let listed: unknown;
  try {
    listed = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!Array.isArray(listed)) return undefined;
  const sessions: Record<string, SessionStatus> = {};
  for (const entry of listed as { sessionId?: unknown; status?: unknown }[]) {
    if (typeof entry?.sessionId !== "string") continue;
    const status = entry.status;
    sessions[entry.sessionId] = status === undefined || status === "idle" ? "idle" : status === "waiting" ? "waiting" : "busy";
  }
  return sessions;
}

// The first `claude` found, or undefined.
export function findClaude(env: NodeJS.ProcessEnv, home: string, claudeCodeExtension: string | undefined): string | undefined {
  return claudeCandidates(env, home, claudeCodeExtension).find((file) => {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
}

// Where `claude` can be, in order: on the PATH, which VS Code started from the Dock may lack;
// where its installers put it; and in the Claude Code extension, which brings its own.
export function claudeCandidates(env: NodeJS.ProcessEnv, home: string, claudeCodeExtension: string | undefined): string[] {
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  return [
    ...(env.PATH ?? "").split(path.delimiter).filter(Boolean).map((folder) => path.join(folder, name)),
    path.join(home, ".local", "bin", name),
    path.join(home, ".claude", "local", name),
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
    ...(claudeCodeExtension ? [path.join(claudeCodeExtension, "resources", "native-binary", name)] : []),
  ];
}
