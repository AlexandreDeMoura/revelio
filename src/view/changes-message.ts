// What git says of each Flow, read by the same code as the web view's, and which Flows are new:
// their file is not committed yet. With it, for the Changes page, the last commits and the Flows
// each changed, and the files not committed yet that changed a Flow.
import path from "node:path";
import { readGit } from "../change-git.js";
import type { FileChange } from "../code-changes.js";
import { knowledgeBaseAnchors, type FlowAnchors } from "../flow-anchors.js";
import { changeReader } from "../flow-changes.js";
import type { KnowledgeBase } from "../knowledge-base.js";
import { readKnowledgeBase } from "../read-knowledge-base.js";
import type { ExtensionMessage, FlowChange, RecentCommit, UncommittedFile } from "./messages.js";

// `appRoot` is the folder open in VS Code, or undefined when none is. `home` is the Builder's
// home folder, where Revelio keeps its Knowledge base versions of the app.
export async function changesMessage(
  appRoot: string | undefined,
  home: string,
  kb?: KnowledgeBase,
): Promise<Extract<ExtensionMessage, { type: "changes" }>> {
  if (!appRoot) return { type: "changes", flows: null, newFlows: [], recent: [], uncommitted: {} };
  const newFlows = newFlowsOf(appRoot);
  let reader: Awaited<ReturnType<typeof changeReader>> | undefined;
  try {
    const anchors = knowledgeBaseAnchors(kb ?? readKnowledgeBase(appRoot).knowledgeBase);
    reader = await changeReader(appRoot, home, anchors);
    const flows: Record<string, FlowChange> = {};
    for (const [flow, { uncommitted, last }] of Object.entries(reader.changes.flows)) {
      flows[flow] = last
        ? {
            uncommitted,
            last: {
              sha: last.sha,
              subject: last.subject,
              date: last.date,
              files: filesThatChanged(last.files, flow),
            },
          }
        : { uncommitted };
    }
    const recent: RecentCommit[] = reader.changes.recent.map((commit) => ({
      sha: commit.sha,
      subject: commit.subject,
      date: commit.date,
      flows: Object.fromEntries(commit.flows.map((flow) => [flow, filesThatChanged(commit.files, flow)])),
    }));
    const uncommitted: Record<string, UncommittedFile[]> = {};
    for (const flow of reader.changes.uncommitted.flows) {
      uncommitted[flow] = reader.changes.uncommitted.files
        .filter((file) => file.flows.includes(flow))
        .map((file) => ({ file: file.path, parts: partsChanged(file, flow, anchors) }));
    }
    return { type: "changes", flows, newFlows, recent, uncommitted };
  } catch {
    // Outside a git repo, or in one with no commit, git has nothing to say: the page shows the Flow without it.
    return { type: "changes", flows: null, newFlows, recent: [], uncommitted: {} };
  } finally {
    reader?.close();
  }
}

// The files whose change changed the Flow.
function filesThatChanged(files: FileChange[], flow: string): string[] {
  return files.filter((file) => file.flows.includes(flow)).map((file) => file.path);
}

// The ids of the Flow's Parts whose change in the file changed it: those whose Anchor names a
// symbol that changed, and those whose Anchor names the whole file. When git cannot say which
// symbols changed, as in a binary file, every Part of the Flow that points into the file.
function partsChanged(file: FileChange, flow: string, anchors: FlowAnchors): string[] {
  const own = (anchors[flow] ?? []).filter((anchor) => anchor.file === file.path);
  const changed = new Set(file.symbols.filter((symbol) => symbol.flows.includes(flow)).map((symbol) => symbol.name));
  const named = own.filter((anchor) => !anchor.symbol || changed.has(anchor.symbol));
  return [...new Set((named.length ? named : own).map((anchor) => anchor.part))];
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
