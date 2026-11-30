// What the Overview says of the agent's and the terminal's work: each activity event in words,
// the entries it adds to Happening now, and, while the agent maps, the Area it works in and the
// Flow to write it writes.
import type { AgentWork } from "../../../../src/view/agent-work.js";
import type { ActivityEvent, KnowledgeBase, MappingRecord } from "../../src/messages";
import type { Happening } from "./happening-now";
import { plural } from "./text";
import { checkCommand, type Overview } from "./to-overview";

// The names an event's words need, from the knowledge base and the Mapping record.
export type ActivityWords = {
  // The name of a Flow or a Flow to write, by its id.
  flowName(id: string): string | undefined;
  // The name of the Area a file belongs to, when the knowledge base or the Mapping record says.
  areaOf(file: string): string | undefined;
};

export function activityWords(kb: KnowledgeBase, mapping: MappingRecord | null): ActivityWords {
  const names = new Map<string, string>();
  for (const area of Object.values(kb.areas))
    for (const [id, entry] of Object.entries(area.flows_to_write ?? {})) names.set(id, entry?.name ?? id);
  for (const [id, flow] of Object.entries(kb.flows)) if (flow) names.set(id, flow.name);

  // A file an Anchor points to belongs to the Area of the Flows whose Steps name its Part, when they are all in one.
  const areasOfFile = new Map<string, Set<string>>();
  for (const flow of Object.values(kb.flows)) {
    if (!flow) continue;
    const area = kb.areas[flow.area]?.name ?? flow.area;
    for (const part of new Set(flow.paths.flatMap((path) => path.steps.flatMap((step) => step.parts ?? []))))
      for (const anchor of kb.parts[part]?.anchors ?? []) {
        const file = anchor.at.split("#")[0]!;
        areasOfFile.set(file, (areasOfFile.get(file) ?? new Set()).add(area));
      }
  }
  return {
    flowName: (id) => names.get(id),
    areaOf: (file) => {
      if (mapping && Object.hasOwn(mapping.files, file)) return mapping.files[file];
      const areas = areasOfFile.get(file);
      return areas?.size === 1 ? [...areas][0] : undefined;
    },
  };
}

// The event in words, as Happening now and the status line say it.
export function eventText(event: ActivityEvent, words: ActivityWords): string {
  const flow = (id: string) => `the Flow “${words.flowName(id) ?? id}”`;
  switch (event.event) {
    case "prompt": {
      const prefix = event.agent === "codex" ? "$" : "/";
      if (event.skill === "map-the-app") return `The agent started mapping with ${prefix}map-the-app`;
      if (event.skill === "write-a-flow") return `The agent started writing a Flow with ${prefix}write-a-flow`;
      if (event.skill) return `The agent started ${prefix}${event.skill}`;
      return "The agent is working on your prompt";
    }
    case "skill":
      if (event.skill === "map-the-app") return "The agent started mapping";
      if (event.skill === "write-a-flow") return "The agent started writing a Flow";
      return "The agent started bringing the knowledge base up to date";
    case "tool":
      return "The agent is working in the terminal";
    case "read": {
      const area = event.file && words.areaOf(event.file);
      return area ? `Reading the code behind ${area}` : event.file ? `Reading ${event.file}` : "Reading the code";
    }
    case "wrote": {
      const id = event.file && /^knowledge-base\/flows\/(.+)\.yaml$/.exec(event.file)?.[1];
      if (id) return `Writing ${flow(id)}`;
      return event.file ? `${event.file.startsWith("knowledge-base/") ? "Writing" : "Changing"} ${event.file}` : "Changing the code";
    }
    case "progress":
      return event.flow ? `Writing ${flow(event.flow)}` : `Working on the Area “${event.area}”`;
    case "waiting":
      return "The agent is waiting for you in the chat";
    case "stopped":
      return "The agent stopped";
    case "ended":
      return "The agent's session ended";
    case "check": {
      const said = event.passed ? "Knowledge base check passed." : `Knowledge base check failed: ${plural(event.problems, "problem")}.`;
      return `${event.by === "stop-hook" ? "When the agent stopped" : checkCommand}: ${said}`;
    }
  }
}

// A skill typed in the chat comes twice, as the prompt sent and as the prompt Claude Code expands,
// a moment apart.
const SAME_PROMPT_MS = 5_000;

// What Happening now lists of the events since `since`, in ms, the newest first. The files the
// agent writes are left out, since what they change in the knowledge base is listed already. The
// files it reads one after the other are one entry: the last one. A skill typed once is one entry.
export function activityHappenings(events: readonly ActivityEvent[], since: number, words: ActivityWords): Happening[] {
  const listed: Happening[] = [];
  // Where the last entry of each session is in `listed`, when it is a file read.
  const reading = new Map<string | undefined, number>();
  // The last prompt of each session that started a skill.
  const prompted = new Map<string | undefined, { skill?: string; at: number }>();
  for (const event of events) {
    const at = Date.parse(event.at);
    if (at < since || !shown(event)) continue;
    if (event.event === "prompt") {
      const last = prompted.get(event.session);
      prompted.set(event.session, { skill: event.skill, at });
      if (last && last.skill === event.skill && at - last.at < SAME_PROMPT_MS) continue;
    }
    const entry: Happening = {
      text: eventText(event, words),
      source: event.by === "terminal" ? "terminal" : "agent",
      at,
      toast: event.event === "check" || event.event === "waiting",
    };
    const read = reading.get(event.session);
    if (event.event === "read" && read !== undefined) listed[read] = entry;
    else listed.push(entry);
    if (event.event === "read") reading.set(event.session, read ?? listed.length - 1);
    else reading.delete(event.session);
  }
  return listed.reverse();
}

function shown(event: ActivityEvent): boolean {
  if (event.event === "wrote" || event.event === "tool") return false;
  if (event.event === "prompt") return event.skill !== undefined;
  if (event.event === "waiting") return event.for !== "idle_prompt";
  return true;
}

// The knowledge base's happenings, with the agent as their source when it wrote their file just before.
export function withSources(happenings: readonly Happening[], events: readonly ActivityEvent[]): Happening[] {
  return happenings.map((happening) => {
    const wrote = events.some(
      (event) =>
        event.event === "wrote" &&
        event.by === "agent" &&
        event.file === happening.file &&
        happening.at - Date.parse(event.at) < 60_000 &&
        Date.parse(event.at) - happening.at < 5_000,
    );
    return wrote ? { ...happening, source: "agent" } : happening;
  });
}

// Both feeds, the newest first.
export function merged(...feeds: Happening[][]): Happening[] {
  return feeds.flat().sort((a, b) => b.at - a.at);
}

// What the Overview shows while the agent maps the app.
export type LiveWork = {
  waiting: boolean;
  // What the agent does now, in words.
  text: string;
  // The id of the Area it works in, shown in blue.
  area?: string;
  // The id of the Flow to write it writes.
  writing?: string;
};

// The Area is the one the skill reported, else the one the Mapping record has in progress, else
// the Area of the last file read. Nothing while the agent is not mapping.
export function liveWork(
  work: AgentWork | undefined,
  overview: Overview,
  words: ActivityWords,
  mapping: MappingRecord | null,
): LiveWork | undefined {
  if (!work?.mapping) return undefined;
  const inProgress = mapping?.areas.find((area) => area.state === "in progress" || area.state === "list to correct")?.name;
  const areaName = work.area ?? inProgress ?? (work.lastRead && words.areaOf(work.lastRead));
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const area = areaName ? overview.areas.find((candidate) => same(candidate.name, areaName) || candidate.id === areaName)?.id : undefined;
  const toWrite = overview.areas.flatMap((candidate) => candidate.toWrite);
  const writing = work.writing
    ? toWrite.find((entry) => ("id" in work.writing! ? entry.id === work.writing.id : same(entry.name, work.writing!.name)))?.id
    : undefined;
  return {
    waiting: work.waiting,
    text: work.waiting ? "The agent is waiting for you in the chat." : sentence(eventText(work.latest, words)),
    ...(area && { area }),
    ...(writing && { writing }),
  };
}

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);
