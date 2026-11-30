// Finds a command on this computer, such as `claude` or `codex`.
import fs from "node:fs";
import path from "node:path";

// The first file that exists and can run, or undefined.
export function firstExecutable(files: string[]): string | undefined {
  return files.find((file) => {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
}

// `name` in each folder of the PATH.
export function onPath(name: string, env: NodeJS.ProcessEnv): string[] {
  return (env.PATH ?? "").split(path.delimiter).filter(Boolean).map((folder) => path.join(folder, name));
}
