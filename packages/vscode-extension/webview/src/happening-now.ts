// What the Overview's Happening now lists: what changed in the knowledge base between two that the
// extension sent, as files under knowledge-base/ were saved. What the agent and the terminal did
// is added by `activity.ts`.
import type { KnowledgeBase, MappingRecord } from "../../src/messages";
import { plural } from "./text";

export type Happening = {
  text: string;
  // Where it comes from: a file saved under knowledge-base/, the agent in the chat, or a terminal.
  source: "file" | "agent" | "terminal";
  // When it happened, or when the view saw it, in ms.
  at: number;
  // The file it changed, from the app's root, for a change in the knowledge base.
  file?: string;
  // Whether the toast at the bottom of the view says it. The agent's file reads are too many.
  toast?: boolean;
};

type Flow = NonNullable<KnowledgeBase["flows"][string]>;

// What changed from `before` to `after`, seen at `at`, in the order of the knowledge base.
export function happenings(before: KnowledgeBase, after: KnowledgeBase, at: number): Happening[] {
  const found: { text: string; file: string }[] = [];
  const add = (text: string, file: string) => found.push({ text, file });
  for (const [id, flow] of Object.entries(after.flows)) {
    if (!flow) continue;
    const file = flowFile(id);
    const was = before.flows[id];
    if (!was) {
      add(`Saved the Flow “${flow.name}”`, file);
      const parts = partsOf(flow).size;
      if (parts > 0) add(linked(parts, flow.name), file);
      continue;
    }
    const [had, has] = [partsOf(was), partsOf(flow)];
    const added = [...has].filter((part) => !had.has(part)).length;
    const removed = [...had].some((part) => !has.has(part));
    if (removed || withoutParts(was) !== withoutParts(flow)) add(`Changed the Flow “${flow.name}”`, file);
    if (added > 0) add(linked(added, flow.name), file);
  }
  for (const [id, flow] of Object.entries(before.flows))
    if (flow && !after.flows[id]) add(`Removed the Flow “${flow.name}”`, flowFile(id));
  const toWriteBefore = flowsToWrite(before);
  for (const [id, name] of flowsToWrite(after))
    if (!toWriteBefore.has(id) && !before.flows[id]) add(`Added the Flow to write “${name}”`, "knowledge-base/areas.yaml");
  return found.map(({ text, file }) => ({ text, source: "file", at, file, toast: true }));
}

// What the Mapping record says that it did not before, seen at `at`: that it was saved, and the Areas it names first.
export function recordHappenings(before: MappingRecord | null, after: MappingRecord | null, at: number): Happening[] {
  if (!after) return [];
  const found: string[] = [];
  if (!before) found.push(`Saved ${recordFile}`);
  if (!before?.areas.length && after.areas.length)
    found.push(`Found ${plural(after.areas.length, "Area")}: ${after.areas.map(({ name }) => name).join(", ")}`);
  return found.map((text) => ({ text, source: "file", at, file: recordFile, toast: true }));
}

// How long ago `at` was, at `now`, both in ms: "now", "12s ago", "3 min ago", "2 h ago".
export function since(at: number, now: number): string {
  const seconds = Math.round((now - at) / 1000);
  if (seconds < 5) return "now";
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  return `${Math.round(seconds / 3600)} h ago`;
}

const recordFile = "knowledge-base/mapping-record.md";
const flowFile = (id: string) => `knowledge-base/flows/${id}.yaml`;

const linked = (parts: number, flow: string) => `Linked ${parts} Part${parts === 1 ? "" : "s"} to “${flow}”`;

// The Parts the Steps of every path of the Flow name.
function partsOf(flow: Flow): Set<string> {
  return new Set(flow.paths.flatMap((path) => path.steps.flatMap((step) => step.parts ?? [])));
}

// The Flow as text, without the Parts its Steps name.
function withoutParts(flow: Flow): string {
  return JSON.stringify(flow, (key, value: unknown) => (key === "parts" ? undefined : value));
}

// Every Flow to write's name, by id.
function flowsToWrite(kb: KnowledgeBase): Map<string, string> {
  return new Map(
    Object.values(kb.areas).flatMap((area) => Object.entries(area.flows_to_write ?? {}).map(([id, entry]) => [id, entry?.name ?? id])),
  );
}
