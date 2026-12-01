// The Builder's Casebook of the app open in VS Code.
import type { CasebookEntry } from "../case.js";
import { casebookFile, changeCasebook, readCasebook } from "../casebook.js";
import { readFlags } from "../flags.js";
import { readKnowledgeBase } from "../read-knowledge-base.js";
import type { ExtensionMessage, WebviewMessage } from "./messages.js";

export type CaseChange = Extract<WebviewMessage, { type: "judgeCase" | "undoCase" | "followUpCase" }>;

// `appRoot` is the folder open in VS Code, or undefined when none is. `home` is the Builder's
// home folder, where Revelio keeps their Casebook.
export function casebookMessage(appRoot: string | undefined, home: string): Extract<ExtensionMessage, { type: "casebook" }> {
  const file = appRoot && casebookFile(appRoot, home);
  if (!file) return { type: "casebook", state: { kind: "nowhere" } };
  try {
    return { type: "casebook", state: { kind: "kept", cases: readCasebook(file) } };
  } catch (error) {
    return { type: "casebook", state: { kind: "unreadable", file, detail: (error as Error).message } };
  }
}

// Writes the change, and returns undefined, or returns why it was refused, in words for the
// Builder. Only a Case of the current Knowledge base can be judged. Undo gives back what the
// Casebook held, current or not. A follow-up changes nothing else of the entry, and is kept even when
// the agent has already removed the Flag.
export function changeCase(appRoot: string, home: string, change: CaseChange, read = readKnowledgeBase): string | undefined {
  const file = casebookFile(appRoot, home);
  if (!file) return "the Casebook needs a git repo with at least one commit.";
  if (change.type === "judgeCase" && !readFlags(read(appRoot).knowledgeBase).readable.some(({ flag }) => flag.id === change.flag))
    return "this Case is no longer in the current Knowledge base.";
  const to = entryAfter(file, change);
  if (to === undefined || !changeCasebook(file, change.flag, to, change.was)) return "this Case was changed in another window. Read it again.";
  return undefined;
}

// Undefined for the follow-up of a Case the Casebook no longer has.
function entryAfter(file: string, change: CaseChange): CasebookEntry | null | undefined {
  if (change.type === "judgeCase") return change.entry;
  if (change.type === "undoCase") return change.to;
  const cases = readCasebook(file);
  return Object.hasOwn(cases, change.flag) ? { ...cases[change.flag]!, followUp: change.followUp } : undefined;
}
