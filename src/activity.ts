// Records what the agent, the Stop hook and the terminal do, for the VS Code extension's
// Overview to show live. Each activity event is one line of JSON in
// `~/.revelio/<first commit>/activity/<session>.jsonl`, beside the QA Results, and a terminal's in
// `terminal.jsonl`. It is outside the app, so nothing of it is committed.
import fs from "node:fs";
import path from "node:path";
import type { ActivityBy, ActivityEvent, ActivityWhat } from "./activity-event.js";
import { appDataDirectory } from "./qa-results.js";

export type { ActivityEvent };

// The skills Revelio installs, which an event names. Any other skill is the Builder's own.
const revelioSkills = new Set(["map-the-app", "write-a-flow", "maintain-knowledge-base"]);

// A session file not written for this long is dropped.
const KEPT_MS = 24 * 3600 * 1000;

// A prompt keeps at most this much of what follows a Revelio skill's name.
const ARGS_KEPT = 200;

export function activityFolder(repoRoot: string, home: string): string | undefined {
  const directory = appDataDirectory(repoRoot, home);
  return directory && path.join(directory, "activity");
}

export type NewActivity = { by: ActivityBy; session?: string } & ActivityWhat;

// Appends one event. It never throws: recording what happened must never change what happens.
export function recordActivity(repoRoot: string, home: string, activity: NewActivity, now = new Date()): void {
  try {
    const folder = activityFolder(repoRoot, home);
    if (!folder) return;
    const { by, session, ...what } = activity;
    const event = { v: 1, at: now.toISOString(), checkout: fs.realpathSync(repoRoot), ...(session && { session }), by, ...what };
    fs.mkdirSync(folder, { recursive: true });
    dropOld(folder, now.getTime());
    fs.appendFileSync(path.join(folder, fileOf(session)), JSON.stringify(event) + "\n");
  } catch {
    // Nothing to do: the Overview only shows less.
  }
}

// The file of a session, named so that it stays in the folder whatever the id is.
function fileOf(session: string | undefined): string {
  const name = session?.replace(/[^A-Za-z0-9_-]/g, "");
  return `${name || "terminal"}.jsonl`;
}

function dropOld(folder: string, now: number): void {
  for (const file of fs.readdirSync(folder)) {
    if (!file.endsWith(".jsonl")) continue;
    const full = path.join(folder, file);
    if (now - fs.statSync(full).mtimeMs > KEPT_MS) fs.rmSync(full, { force: true });
  }
}

// Every event of `checkout` in the folder, in the order they happened. A line that cannot be
// read, as one half-written, is skipped.
export function readActivity(folder: string, checkout: string): ActivityEvent[] {
  if (!fs.existsSync(folder)) return [];
  const events: ActivityEvent[] = [];
  for (const file of fs.readdirSync(folder).sort()) {
    if (!file.endsWith(".jsonl")) continue;
    let text: string;
    try {
      text = fs.readFileSync(path.join(folder, file), "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      if (!line) continue;
      try {
        const event = JSON.parse(line) as ActivityEvent;
        if (event?.v === 1 && event.checkout === checkout && typeof event.at === "string") events.push(event);
      } catch {
        // A line being written, or damaged.
      }
    }
  }
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// Who runs a Revelio command: Claude Code sets these in the commands its Bash tool runs, and not
// in a terminal the Builder opened.
export function whoRuns(env: NodeJS.ProcessEnv): { by: ActivityBy; session?: string } {
  const session = env.CLAUDE_CODE_SESSION_ID;
  return env.CLAUDE_CODE_CHILD_SESSION ? { by: "agent", ...(session && { session }) } : { by: "terminal" };
}

type HookInput = {
  hook_event_name?: unknown;
  session_id?: unknown;
  prompt?: unknown;
  command_name?: unknown;
  command_args?: unknown;
  tool_name?: unknown;
  tool_input?: { file_path?: unknown; skill?: unknown };
  notification_type?: unknown;
};

// What one Claude Code hook's input says happened, keeping only what an event may hold, or
// undefined for what Revelio does not record. `roots` are the app's folder, as several paths
// can name it (a link and its target): a file's path is kept from the first that holds it.
export function hookEvent(raw: unknown, roots: string[]): ({ session?: string } & ActivityWhat) | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const input = raw as HookInput;
  const what = whatHappened(input, roots);
  if (!what) return undefined;
  const session = typeof input.session_id === "string" ? input.session_id : undefined;
  return { ...(session && { session }), ...what };
}

function whatHappened(input: HookInput, roots: string[]): ActivityWhat | undefined {
  switch (input.hook_event_name) {
    case "UserPromptSubmit": {
      const typed = typeof input.prompt === "string" ? /^\/([\w:-]+)(?:\s+([\s\S]*))?$/.exec(input.prompt.trim()) : null;
      return { event: "prompt", ...skillWith(typed?.[1], typed?.[2]) };
    }
    case "UserPromptExpansion":
      return { event: "prompt", ...skillWith(input.command_name, input.command_args) };
    case "PostToolUse": {
      const tool = input.tool_name;
      if (tool === "Skill") {
        const skill = revelioSkill(input.tool_input?.skill);
        return skill ? { event: "skill", skill } : undefined;
      }
      if (tool !== "Read" && tool !== "Write" && tool !== "Edit") return undefined;
      const file = fromRoot(input.tool_input?.file_path, roots);
      return { event: tool === "Read" ? "read" : "wrote", ...(file && { file }) };
    }
    case "Notification":
      return { event: "waiting", for: typeof input.notification_type === "string" ? input.notification_type : "" };
    case "Stop":
    case "StopFailure":
      return { event: "stopped" };
    case "SessionEnd":
      return { event: "ended" };
    default:
      return undefined;
  }
}

// The skill and its words, when `name` is a Revelio skill, with or without a plugin's prefix.
function skillWith(name: unknown, args: unknown): { skill?: string; args?: string } {
  const skill = revelioSkill(name);
  if (!skill) return {};
  const words = typeof args === "string" ? args.trim().slice(0, ARGS_KEPT) : "";
  return { skill, ...(words && { args: words }) };
}

function revelioSkill(name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  const bare = name.replace(/^\//, "").split(":").at(-1)!;
  return revelioSkills.has(bare) ? bare : undefined;
}

// The file's path from the first root that holds it, with `/`: as the agent names it, else with
// its links resolved.
function fromRoot(file: unknown, roots: string[]): string | undefined {
  if (typeof file !== "string" || !path.isAbsolute(file)) return undefined;
  return below(file, roots) ?? below(resolved(file), roots);
}

function below(file: string | undefined, roots: string[]): string | undefined {
  for (const root of file === undefined ? [] : roots) {
    const relative = path.relative(root, file!);
    if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) return relative.split(path.sep).join("/");
  }
  return undefined;
}

// The file with its links resolved, or its folder's when the file is gone.
function resolved(file: string): string | undefined {
  try {
    return fs.realpathSync(file);
  } catch {
    try {
      return path.join(fs.realpathSync(path.dirname(file)), path.basename(file));
    } catch {
      return undefined;
    }
  }
}
