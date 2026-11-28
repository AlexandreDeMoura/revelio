// The folder that has the Revelio package, where `npx revelio-ai check` runs: the app's folder,
// or the folder of the app that the Stop hook runs Revelio from, such as `.dogfood/` in Revelio's
// own repo. The app's folder when neither has it, so `npx` can still find Revelio.
import fs from "node:fs";
import path from "node:path";

// The folder `init` wrote in the Stop hook's command, from the app's root.
const hookFolder = /show-toplevel\)\/(.*?)\/?node_modules\/\.bin\/revelio" stop-hook$/;

export function packageFolder(appRoot: string): string {
  if (fs.existsSync(path.join(appRoot, "node_modules", "revelio-ai"))) return appRoot;
  for (const command of stopHookCommands(appRoot)) {
    const folder = hookFolder.exec(command)?.[1];
    if (folder && fs.existsSync(path.join(appRoot, folder, "node_modules", "revelio-ai"))) return path.join(appRoot, folder);
  }
  return appRoot;
}

type Settings = { hooks?: { Stop?: { hooks?: { command?: string }[] }[] } };

function stopHookCommands(appRoot: string): string[] {
  let settings: Settings;
  try {
    settings = JSON.parse(fs.readFileSync(path.join(appRoot, ".claude", "settings.json"), "utf8")) as Settings;
  } catch {
    return [];
  }
  return (settings.hooks?.Stop ?? []).flatMap((group) => group.hooks ?? []).flatMap((hook) => hook.command ?? []);
}
