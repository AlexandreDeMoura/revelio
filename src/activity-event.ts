// What the agent, the Stop hook and the terminal did, as Revelio records it for the VS Code
// extension's Overview: one activity event per line, in the Builder's home folder (see
// `activity.ts`). Only types: the extension's webview, which runs in a browser, imports this file too.
//
// An event never holds a file's content or a command's text: only paths from the app's root, the
// names of Revelio's skills, and what Revelio's own commands say.

// Who did it: the agent (its tools, its prompts, a Revelio command it ran), the Stop hook when the
// agent stops, or the Builder in a terminal.
export type ActivityBy = "agent" | "stop-hook" | "terminal";

export type ActivityWhat =
  // The Builder sent a prompt. `skill` and `args` when it starts a Revelio skill.
  | { event: "prompt"; skill?: string; args?: string }
  // The agent started a Revelio skill itself.
  | { event: "skill"; skill: string }
  // The agent read or wrote a file: its path from the app's root, when it is in the app.
  | { event: "read" | "wrote"; file?: string }
  // Codex completed a shell command. Its text and output stay private.
  | { event: "tool" }
  // The agent waits for the Builder: `for` is what Claude Code says, such as `permission_prompt`.
  | { event: "waiting"; for: string }
  // The agent stopped, and waits for the next prompt; or its session ended.
  | { event: "stopped" | "ended" }
  // A Revelio skill says what it works on: an Area, by its name, or a Flow, by its id.
  | { event: "progress"; area?: string; flow?: string }
  // The Deterministic Check ran: whether it passed, and how many problems it found.
  | { event: "check"; passed: boolean; problems: number };

export type ActivityEvent = {
  v: 1;
  // When it happened, as an ISO date.
  at: string;
  // The checkout it happened in: its folder, with links resolved.
  checkout: string;
  // The agent's session, when it is the agent's or the Stop hook's.
  session?: string;
  // Older events and Claude Code hooks omit this field.
  agent?: "codex";
  by: ActivityBy;
} & ActivityWhat;
