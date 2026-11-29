// Turns the knowledge base and what git says of it into what the Changes page shows: the Flows
// the work not committed yet changed, then the last commits, the newest first. Each commit that
// changed a Flow shows with its Flows; each run of commits that changed none is folded into one.
import type { KnowledgeBase, RecentCommit, UncommittedFile } from "../../src/messages";
import { withArticle } from "./text";
import { ago, flowOrder } from "./to-flow";

export type ChangedFlow = {
  id: string;
  name: string;
  // Its Area and its Actor: "Grocery list · done by a Cook".
  about: string;
};

export type UncommittedFlow = ChangedFlow & {
  // Each file whose change changed it, with the names of its Parts that point into the file.
  because: { file: string; parts: string[] }[];
};

export type CommitGroup = {
  kind: "commit";
  sha: string;
  short: string;
  subject: string;
  // How long ago the commit was made.
  ago: string;
  flows: ChangedFlow[];
  // The files whose change in the commit changed its Flows, once each.
  files: string[];
};

// Commits one after the other that changed no Flow, the newest first.
export type QuietGroup = {
  kind: "quiet";
  // The day they were made, or the first and the last of those days: "Today", "Nov 10 – Nov 18".
  when: string;
  commits: { sha: string; short: string; subject: string }[];
};

export type Changes = {
  uncommitted: UncommittedFlow[];
  groups: (CommitGroup | QuietGroup)[];
  // How many commits git read.
  commits: number;
};

// `recent` and `uncommitted` are as the extension sends them. A Flow the knowledge base no longer
// has is left out.
export function toChanges(
  kb: KnowledgeBase,
  recent: RecentCommit[],
  uncommitted: Record<string, UncommittedFile[]>,
  now = Date.now(),
): Changes {
  const order = flowOrder(kb).filter((id) => kb.flows[id]);
  const changed = (ids: Record<string, unknown>) => order.filter((id) => Object.hasOwn(ids, id));
  const about = (id: string): ChangedFlow => {
    const flow = kb.flows[id]!;
    const area = kb.areas[flow.area]?.name ?? flow.area;
    const actor = kb.actors[flow.actor]?.name ?? flow.actor;
    return { id, name: flow.name, about: `${area} · done by ${withArticle(actor)}` };
  };

  const groups: Changes["groups"] = [];
  const short = (sha: string) => sha.slice(0, 7);
  for (let i = 0; i < recent.length; ) {
    const commit = recent[i]!;
    const flows = changed(commit.flows);
    if (flows.length) {
      groups.push({
        kind: "commit",
        sha: commit.sha,
        short: short(commit.sha),
        subject: commit.subject,
        ago: ago(commit.date, now),
        flows: flows.map(about),
        files: [...new Set(flows.flatMap((id) => commit.flows[id]!))],
      });
      i++;
      continue;
    }
    let end = i;
    while (end < recent.length && !changed(recent[end]!.flows).length) end++;
    const run = recent.slice(i, end);
    groups.push({
      kind: "quiet",
      when: days(run.at(-1)!.date, run[0]!.date, now),
      commits: run.map(({ sha, subject }) => ({ sha, short: short(sha), subject })),
    });
    i = end;
  }

  return {
    uncommitted: changed(uncommitted).map((id) => ({
      ...about(id),
      because: uncommitted[id]!.map(({ file, parts }) => ({ file, parts: parts.map((part) => kb.parts[part]?.name ?? part) })),
    })),
    groups,
    commits: recent.length,
  };
}

// "Today", "Nov 18", or "Nov 10 – Nov 18" from the oldest day to the newest.
function days(oldest: string, newest: string, now: number): string {
  const [from, to] = [day(oldest, now), day(newest, now)];
  return from === to ? to : `${from} – ${to}`;
}

function day(date: string, now: number): string {
  const at = new Date(date);
  const today = new Date(now);
  if (at.toDateString() === today.toDateString()) return "Today";
  return at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(at.getFullYear() !== today.getFullYear() && { year: "numeric" }),
  });
}
