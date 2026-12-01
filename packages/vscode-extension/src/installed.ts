// Whether Revelio is installed in the app: whether it has the skill that maps it, which `init`
// writes at the root of the git repo, at or above the folder open in VS Code.
import fs from "node:fs";
import path from "node:path";

const skill = path.join(".claude", "skills", "map-the-app", "SKILL.md");

export function revelioInstalled(appRoot: string): boolean {
  return fs.existsSync(path.join(gitRoot(appRoot) ?? appRoot, skill));
}

// A worktree has a `.git` file in place of the folder.
function gitRoot(folder: string): string | undefined {
  for (let at = folder; ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, ".git"))) return at;
    if (path.dirname(at) === at) return undefined;
  }
}
