// What git says of each Flow, read by the same code as the web view's, and which Flows are new:
// their file is not committed yet.
import path from "node:path";
import { readGit } from "../../../src/change-git.js";
import { changeReader } from "../../../src/flow-changes.js";
import type { ExtensionMessage, FlowChange } from "./messages";

// `appRoot` is the folder open in VS Code, or undefined when none is. `home` is the Builder's
// home folder, where Revelio keeps its Knowledge base versions of the app.
export async function changesMessage(
  appRoot: string | undefined,
  home: string,
): Promise<Extract<ExtensionMessage, { type: "changes" }>> {
  if (!appRoot) return { type: "changes", flows: null, newFlows: [] };
  const newFlows = newFlowsOf(appRoot);
  let reader: Awaited<ReturnType<typeof changeReader>> | undefined;
  try {
    reader = await changeReader(appRoot, home);
    const flows: Record<string, FlowChange> = {};
    for (const [flow, { uncommitted, last }] of Object.entries(reader.changes.flows)) {
      flows[flow] = last
        ? {
            uncommitted,
            last: {
              sha: last.sha,
              subject: last.subject,
              date: last.date,
              files: last.files.filter((file) => file.flows.includes(flow)).map((file) => file.path),
            },
          }
        : { uncommitted };
    }
    return { type: "changes", flows, newFlows };
  } catch {
    // Outside a git repo, or in one with no commit, git has nothing to say: the page shows the Flow without it.
    return { type: "changes", flows: null, newFlows };
  } finally {
    reader?.close();
  }
}

// Where the Flow files are, from the app's root.
const flowsFolder = "knowledge-base/flows";

// The ids of the Flows whose file git sees as new: not tracked yet, or added and not committed.
// None outside a git repo.
function newFlowsOf(appRoot: string): string[] {
  try {
    const lines = (text: string) => text.split("\n").filter(Boolean);
    const files = [
      ...lines(readGit(appRoot, "ls-files", "--others", "--exclude-standard", "--", flowsFolder)),
      ...lines(readGit(appRoot, "diff", "--cached", "--name-only", "--diff-filter=A", "--relative", "--", flowsFolder)),
    ];
    const ids = files
      .filter((file) => path.posix.dirname(file) === flowsFolder && file.endsWith(".yaml"))
      .map((file) => path.posix.basename(file, ".yaml"));
    return [...new Set(ids)];
  } catch {
    return [];
  }
}
