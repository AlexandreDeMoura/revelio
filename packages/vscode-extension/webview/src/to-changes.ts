import type { KnowledgeBase, RecentCommit } from "../../src/messages";
import { withArticle } from "./text";
import { ago } from "./to-flow";

export type ChangedFlow = { id: string; name: string; about: string; available: boolean };
export type CommitGroup = Omit<RecentCommit, "date"> & { short: string; ago: string; flows: ChangedFlow[] };
export type Changes = CommitGroup[];

export function toChanges(kb: KnowledgeBase, recent: RecentCommit[], now = Date.now()): Changes {
  return recent.map((commit) => ({
    sha: commit.sha,
    subject: commit.subject,
    files: commit.files,
    short: commit.sha.slice(0, 7),
    ago: ago(commit.date, now),
    flows: commit.files.map((file) => {
      const filename = file.slice(file.lastIndexOf("/") + 1);
      const id = filename.slice(0, -".yaml".length);
      const flow = kb.flows[id];
      if (!flow) return { id, name: filename, about: "Flow unavailable in this checkout", available: false };
      const area = kb.areas[flow.area]?.name ?? flow.area;
      const actor = kb.actors[flow.actor]?.name ?? flow.actor;
      return { id, name: flow.name, about: `${area} · done by ${withArticle(actor)}`, available: true };
    }),
  }));
}
