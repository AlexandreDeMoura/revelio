// Shared Git data for the Overview, Flow page and Changes page.
import path from "node:path";
import { readGit } from "../change-git.js";
import { knowledgeBaseAnchors } from "../flow-anchors.js";
import { changeReader } from "../flow-changes.js";
import type { KnowledgeBase } from "../knowledge-base.js";
import { readKnowledgeBase } from "../read-knowledge-base.js";
import type { ExtensionMessage, FlowChange, RecentCommit } from "./messages.js";

// `appRoot` is the folder open in VS Code, or undefined when none is. `home` is the Builder's
// home folder, where Revelio keeps its Knowledge base versions of the app.
export async function changesMessage(
  appRoot: string | undefined,
  home: string,
  kb?: KnowledgeBase,
): Promise<Extract<ExtensionMessage, { type: "changes" }>> {
  if (!appRoot) return { type: "changes", flows: null, newFlows: [], recent: null };
  const newFlows = newFlowsOf(appRoot);
  const recent = recentFlowFileCommits(appRoot);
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
              files: last.files.filter(file => file.flows.includes(flow)).map(file => file.path),
            },
          }
        : { uncommitted };
    }
    return { type: "changes", flows, newFlows, recent };
  } catch {
    return { type: "changes", flows: null, newFlows, recent };
  } finally {
    reader?.close();
  }
}

const flowsFolder = "knowledge-base/flows";

// Git limits the result after matching the path, so unrelated commits cannot
// push a Flow-file edit out of the timeline. --relative supports nested apps.
function recentFlowFileCommits(root: string): RecentCommit[] | null {
  try {
    const log = readGit(root, "--no-literal-pathspecs", "log", "--first-parent", "--diff-merges=first-parent",
      "--root", "--relative", "--find-renames", "--name-only", "-z", "--no-show-signature", "-30",
      "--format=%x00%H%x00%cI%x00%s", "--ignore-missing", "HEAD", "--", `:(glob)${flowsFolder}/*.yaml`);
    const fields = log.split("\0");
    const commits: RecentCommit[] = [];
    // An empty field starts each header. Git puts a newline before the first path.
    for (let i = 1; i < fields.length - 1; i++) {
      const sha = fields[i++]!;
      const date = fields[i++]!;
      const subject = fields[i++]!;
      const files: string[] = [];
      while (fields[i]) files.push(fields[i++]!.replace(/^\n/, ""));
      if (files.length) commits.push({ sha, date, subject, files });
    }
    return commits;
  } catch {
    return null;
  }
}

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
