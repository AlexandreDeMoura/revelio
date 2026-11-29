// Tells when Revelio records activity events for the app: the agent's hooks, the Stop hook and
// the check append to files in the Builder's home folder, outside the folder open in VS Code, so
// the watcher of that folder never sees them.
import fs from "node:fs";
import * as vscode from "vscode";

export function watchActivity(folder: string, changed: () => void): vscode.Disposable {
  // VS Code cannot watch in a folder that does not exist yet, as before the first event.
  fs.mkdirSync(folder, { recursive: true });
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(folder), "*.jsonl"));
  watcher.onDidCreate(changed);
  watcher.onDidChange(changed);
  watcher.onDidDelete(changed);
  return watcher;
}
