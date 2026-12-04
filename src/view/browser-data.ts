// The browser polls the small, live parts of the view independently of reading git history.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readGit } from "../change-git.js";
import { refsKey } from "../history.js";
import { appDataDirectory } from "../qa-results.js";
import type { readKnowledgeBase } from "../read-knowledge-base.js";
import { checkoutActivity } from "./activity-message.js";
import { casebookFromFile } from "./casebook-message.js";
import { findClaude, readAgentSessions } from "./agent-sessions.js";
import { wantsPoll } from "./agent-work.js";
import type { ExtensionMessage } from "./messages.js";
import { qaResultsFromFile } from "./qa-results-message.js";

function stamp(file: string) {
  try {
    const stat = fs.statSync(file);
    return [stat.ino, stat.size, stat.ctimeMs];
  } catch { return null; }
}

// Keep the personal data directory across polls. Finding it walks the commit history,
// so do this once per HEAD (and again if a shallow clone is deepened).
export function browserSnapshots(root: string, home: string, read: typeof readKnowledgeBase) {
  const checkout = fs.realpathSync(root);
  let historyKey: string | undefined;
  let directory: string | undefined;
  return async function snapshot() {
    const data = read(root);
    const kb = data.knowledgeBase;
    let gitState: unknown;
    try {
      const [head, index, shallow] = readGit(root, "rev-parse", "HEAD", "--git-path", "index", "--git-path", "shallow").trimEnd().split("\n");
      const key = JSON.stringify([head, stamp(path.resolve(root, shallow!))]);
      if (key !== historyKey) {
        directory = appDataDirectory(root, home);
        historyKey = key;
      }
      gitState = [key, stamp(path.resolve(root, index!)), directory && refsKey(path.join(directory, "history.git"))];
    } catch {
      historyKey = undefined;
      directory = undefined;
    }
    const activity = checkoutActivity(root, directory && path.join(directory, "activity"), checkout, null);
    if (wantsPoll(activity.events, Date.now())) {
      const claude = findClaude(process.env, home, undefined);
      if (claude) activity.sessions = await readAgentSessions(claude, root) ?? null;
    }
    const messages: ExtensionMessage[] = [
      { type: "knowledgeBase", ...data },
      qaResultsFromFile(directory && path.join(directory, "qa-results.json")),
      casebookFromFile(directory && path.join(directory, "casebook.json")),
      activity,
    ];
    const files = new Set(Object.values(kb.parts).flatMap(part => (part?.anchors ?? []).map(a => a.at.split("#")[0]!)));
    const stamps = [...files].map(file => [file, stamp(path.resolve(root, file))]);
    const changesKey = createHash("sha256").update(JSON.stringify([kb.flows, kb.parts, gitState, stamps])).digest("hex");
    return { messages, changesKey };
  };
}
