// What the agent is doing now in the app, from the activity events Revelio records and what
// Claude Code says of its sessions. Both halves use it: the extension, to know when to ask Claude
// Code again, and the webview, to show it. So it is pure, with no Node.
import type { ActivityEvent, SessionStatus } from "./messages.js";

// A session with no event for this long is taken as no longer working: Claude Code runs no hook
// when the Builder presses Esc, and the poll may not run.
export const STALE_MS = 20 * 60_000;

// The skills that map the app. A session is mapping while the last Revelio skill it started is one.
const mappingSkills = new Set(["map-the-app", "write-a-flow"]);

export type AgentWork = {
  session: string;
  // The agent waits for the Builder in the chat, as for a permission.
  waiting: boolean;
  // The last Revelio skill the session started, and whether it maps the app.
  skill?: string;
  mapping: boolean;
  // The newest event of the session.
  latest: ActivityEvent;
  // The Area the skill last said it works on, by its name.
  area?: string;
  // The Flow being written: by its id when the skill said it, by its name when the prompt did.
  writing?: { id: string } | { name: string };
  // The last file the agent read, from the app's root.
  lastRead?: string;
};

// The session working now, the newest first, at `now` in ms. `sessions` is what Claude Code said
// last, or null to go by the events alone.
export function agentWork(
  events: readonly ActivityEvent[],
  sessions: Record<string, SessionStatus> | null,
  now: number,
): AgentWork | undefined {
  const bySession = new Map<string, ActivityEvent[]>();
  for (const event of events) {
    if (!event.session || event.by === "terminal") continue;
    const own = bySession.get(event.session) ?? [];
    // A check result can arrive after the turn ended. It belongs in Happening
    // now, but only counts as activity for a turn that is already underway.
    const previous = own.at(-1);
    if (event.event === "check" && (!previous || idle(previous))) continue;
    own.push(event);
    bySession.set(event.session, own);
  }
  let found: AgentWork | undefined;
  for (const [session, own] of bySession) {
    const latest = own.at(-1)!;
    const polled = latest.agent !== "codex" && sessions !== null;
    const status = live(latest, polled ? sessions[session] : undefined, polled, now);
    if (!status || (found && Date.parse(found.latest.at) > Date.parse(latest.at))) continue;
    found = { session, waiting: status === "waiting", latest, ...whatItDoes(own) };
  }
  return found;
}

// Whether to ask Claude Code how the sessions are: while the events say one may still be working.
export function wantsPoll(events: readonly ActivityEvent[], now: number): boolean {
  return agentWork(events.filter(event => event.agent !== "codex"), null, now) !== undefined;
}

function live(
  latest: ActivityEvent,
  status: SessionStatus | undefined,
  polled: boolean,
  now: number,
): "working" | "waiting" | undefined {
  if (idle(latest)) return undefined;
  if (now - Date.parse(latest.at) > STALE_MS) return undefined;
  if (polled && (status === undefined || status === "idle")) return undefined;
  return latest.event === "waiting" || status === "waiting" ? "waiting" : "working";
}

function idle(event: ActivityEvent): boolean {
  return event.event === "stopped" || event.event === "ended" ||
    (event.event === "waiting" && event.for === "idle_prompt");
}

function whatItDoes(events: ActivityEvent[]): Pick<AgentWork, "skill" | "mapping" | "area" | "writing" | "lastRead"> {
  const out: Pick<AgentWork, "skill" | "mapping" | "area" | "writing" | "lastRead"> = { mapping: false };
  for (const event of events) {
    if ((event.event === "prompt" || event.event === "skill") && event.skill) {
      out.skill = event.skill;
      out.mapping = mappingSkills.has(event.skill);
      const named = event.event === "prompt" && event.args ? /Write the Flow to write “(.+?)”/.exec(event.args)?.[1] : undefined;
      if (named) out.writing = { name: named };
    } else if (event.event === "progress") {
      out.mapping = true;
      if (event.area) out.area = event.area;
      if (event.flow) out.writing = { id: event.flow };
    } else if (event.event === "read" && event.file) out.lastRead = event.file;
  }
  return out;
}
