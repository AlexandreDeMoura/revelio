// The messages between the extension and the webview, in both directions. Both halves import
// this file, so it holds only types: the webview runs in a browser, with no Node.
import type { ActivityEvent } from "../activity-event.js";
import type { CasebookEntry, CasebookState, FollowUp } from "../case.js";
import type { KnowledgeBase, KnowledgeBaseRead } from "../knowledge-base.js";
import type { HandoffOutcome, HandoffTarget, UnavailableTargets } from "./handoff.js";

export type { ActivityEvent, CasebookEntry, CasebookState, KnowledgeBase };

// What `claude agents --json` says of a Claude Code session of the app.
export type SessionStatus = "busy" | "waiting" | "idle";

// What the Mapping record, `knowledge-base/mapping-record.md`, says while the app is mapped: each
// Area by its name with its State, and the Area of each file that declares an Entry point, from
// the app's root.
export type MappingRecord = { areas: { name: string; state: string }[]; files: Record<string, string> };

// What the agent, the Stop hook and the terminal did, and what the Overview needs to show it.
export type Activity = {
  // The events of this checkout, in the order they happened.
  events: ActivityEvent[];
  // Each live session of the app by its id, as Claude Code says. Null when the extension does
  // not ask, or cannot: the events alone then say what the agent does.
  sessions: Record<string, SessionStatus> | null;
  // Null when the app has no Mapping record.
  mapping: MappingRecord | null;
};

// What git says of one Flow: whether the code its Parts' Anchors point to has changes not
// committed, and the last commit that changed it, if one did, with the files (from the app's
// root) whose change in that commit changed the Flow.
export type FlowChange = {
  uncommitted: boolean;
  last?: { sha: string; subject: string; date: string; files: string[] };
};

// A commit that changed Flow files, with their paths relative to the app.
export type RecentCommit = { sha: string; subject: string; date: string; files: string[] };

// A QA Result, as the page shows it.
export type QaState = "passed" | "failed" | "could-not-perform";
export type QaResult = { state: QaState; note: string; date: string };
// Flow id, then path id, then QA Step id. A QA Step with no entry is not checked.
export type QaResults = Record<string, Record<string, Record<string, QaResult>>>;

// A QA Step of one path of one Flow, by their ids.
type QaStepRef = { flow: string; path: string; step: string };

// From the webview to the extension.
export type WebviewMessage =
  // The page has loaded and listens: the extension answers with the knowledge base, then its changes.
  | { type: "ready" }
  // Opens beside the view the place in the code an Anchor's `at` names: `path#Symbol`, from the app's root.
  | { type: "openAnchor"; at: string }
  // Opens beside the view the file of the Flow with this id.
  | { type: "openFlowFile"; flow: string }
  // Asks where a prompt can go: the extension answers with `handoffTargets`.
  | { type: "readHandoffTargets" }
  // Puts a prompt in front of an agent, for the Builder to send: the extension answers with
  // `handedOff`.
  | { type: "handOff"; target: HandoffTarget; prompt: string }
  // Copies the prompt again: the extension answers with `promptCopied`.
  | { type: "copyPrompt"; prompt: string }
  // Shows beside the view what the commit `sha` changed in these files, from the app's root:
  // in every file it changed when it changed none of them.
  | { type: "openCommit"; sha: string; files: string[] }
  // Shows beside the view what is not committed yet in this file, from the app's root.
  | { type: "openUncommitted"; file: string }
  // Records the Builder's QA Result on a QA Step, with their note.
  | ({ type: "recordQaResult"; state: QaState; note: string } & QaStepRef)
  // Changes the note of a QA Result already recorded.
  | ({ type: "noteQaResult"; note: string } & QaStepRef)
  // Sets every QA Step of a path back to not checked.
  | { type: "resetQaResults"; flow: string; path: string }
  // Keeps the Builder's Ruling on the Case of the Flag with this id, or puts the Case aside when
  // the entry has no Ruling. `was` is when the entry the page showed last changed, null when it had none.
  | { type: "judgeCase"; flag: string; entry: CasebookEntry; was: string | null }
  // Gives the Casebook back the entry it had before a Ruling, null when it had none.
  | { type: "undoCase"; flag: string; to: CasebookEntry | null; was: string | null }
  // Keeps what the Builder did after a Ruling: their prompt, and where it was handed over.
  | { type: "followUpCase"; flag: string; followUp: FollowUp; was: string }
  // Opens a terminal in the app's folder. With a command, opens it in the folder that has the
  // Revelio package, and runs the command there, or in `folder`, from the app's root, when it is
  // one of the folders the "installed" message names. Only VS Code takes `folder`.
  | { type: "openTerminal"; command?: string; folder?: string }
  // Opens VS Code's dialog to open a folder, when none is open. Only VS Code has it.
  | { type: "openFolder" };

// From the extension to the webview.
export type ExtensionMessage =
  | { type: "knowledgeBase"; knowledgeBase: KnowledgeBase; problems?: KnowledgeBaseRead["problems"] }
  // Sent after the knowledge base, since git takes longer. `flows` is null when git cannot say,
  // outside a repo for one. `newFlows` holds the ids of the Flows whose file is not committed yet:
  // not tracked, or added only. `recent` holds up to 30 commits with Flow-file edits,
  // newest first, or null when their history cannot be read.
  | {
      type: "changes";
      flows: Record<string, FlowChange> | null;
      newFlows: string[];
      recent: RecentCommit[] | null;
    }
  // The Builder's QA Results. Null when they cannot be recorded: outside a git repo, or in one with no commit.
  | { type: "qaResults"; results: QaResults | null }
  // The Builder's Casebook, shared by the browser and VS Code.
  | { type: "casebook"; state: CasebookState }
  // What the agent, the Stop hook and the terminal did. Sent again when they do more, and when
  // Claude Code says a session changed.
  | ({ type: "activity" } & Activity)
  // Where a prompt cannot go and why, and where the last one went. Sent again when a VS Code
  // extension is installed or removed.
  | { type: "handoffTargets"; unavailable: UnavailableTargets; last: HandoffTarget | null }
  // How the handoff went.
  | { type: "handedOff"; outcome: HandoffOutcome }
  // Whether the prompt is copied, once the page asked to copy it again.
  | { type: "promptCopied"; copied: boolean }
  | { type: "noWorkspace" }
  // Whether Revelio is installed in the app, sent before the knowledge base. Only VS Code sends
  // it: the web view runs from an installed Revelio. When it is not, `packageFolders` names where
  // it can install: the folders with a package.json, from the app's root with `/`. The app's root
  // alone ("") when it has one, and none when no folder has one.
  | { type: "installed"; installed: true }
  | { type: "installed"; installed: false; packageFolders: string[] }
  // An unexpected failure refreshing the view.
  | { type: "error"; message: string };
