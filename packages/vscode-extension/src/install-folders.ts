// Where `npm init revelio@latest` can run in an app without Revelio: a folder with a package.json.
// When the app's own folder has none, as in a repo that holds a Python backend beside a web app,
// the install runs in a folder of the app that has one. `init` still writes the skills, the hooks
// and the knowledge base at the root of the git repo.
import fs from "node:fs";
import path from "node:path";

// How many folders deep the app is searched.
const depth = 3;

// The folders, from the app's root with `/`, that have a package.json, by path: the app's root
// alone ("") when it has one. Not in node_modules, a hidden folder, or below a folder that has one.
export function packageFolders(appRoot: string): string[] {
  if (hasPackageJson(appRoot)) return [""];
  const found: string[] = [];
  const search = (folder: string, level: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(appRoot, folder), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const child = folder ? `${folder}/${entry.name}` : entry.name;
      if (hasPackageJson(path.join(appRoot, child))) found.push(child);
      else if (level < depth) search(child, level + 1);
    }
  };
  search("", 1);
  return found.sort();
}

// The folder `folder` names, from the app's root, when it is one of its package folders.
export function installFolder(appRoot: string, folder: string): string | undefined {
  return packageFolders(appRoot).includes(folder) ? path.join(appRoot, folder) : undefined;
}

function hasPackageJson(folder: string): boolean {
  return fs.existsSync(path.join(folder, "package.json"));
}
