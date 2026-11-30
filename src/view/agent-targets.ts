// Finds Codex on this computer, to hand it a prompt in a terminal.
import path from "node:path";
import { firstExecutable, onPath } from "./find-command.js";

// Where `codex` is, or undefined: on the PATH, which VS Code started from the Dock may lack, or
// where its installers put it.
export function findCodex(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string | undefined {
  const names = platform === "win32" ? ["codex.exe", "codex.cmd"] : ["codex"];
  const folders = [
    path.join(home, ".local", "bin"),
    path.join(home, ".bun", "bin"),
    path.join(home, ".volta", "bin"),
    path.join(home, ".npm-global", "bin"),
    ...(platform === "win32" ? [] : ["/opt/homebrew/bin", "/usr/local/bin"]),
  ];
  return firstExecutable(names.flatMap((name) => [...onPath(name, env), ...folders.map((folder) => path.join(folder, name))]));
}
