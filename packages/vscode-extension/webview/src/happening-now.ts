// What the Overview's Happening now lists: what changed in the knowledge base between two that the
// extension sent, as files under knowledge-base/ were saved. The agent's and the terminal's own
// work come later (packages/vscode-extension/docs/plans/overview-map-and-list.md, milestone 6).
import type { KnowledgeBase } from "../../src/messages";

export type Happening = {
  text: string;
  // Where it comes from: a file saved under knowledge-base/.
  source: "file";
  // When the view saw it, in ms.
  at: number;
};

type Flow = NonNullable<KnowledgeBase["flows"][string]>;

// What changed from `before` to `after`, seen at `at`, in the order of the knowledge base.
export function happenings(before: KnowledgeBase, after: KnowledgeBase, at: number): Happening[] {
  const texts: string[] = [];
  for (const [id, flow] of Object.entries(after.flows)) {
    if (!flow) continue;
    const was = before.flows[id];
    if (!was) {
      texts.push(`Saved the Flow “${flow.name}”`);
      const parts = partsOf(flow).size;
      if (parts > 0) texts.push(linked(parts, flow.name));
      continue;
    }
    const [had, has] = [partsOf(was), partsOf(flow)];
    const added = [...has].filter((part) => !had.has(part)).length;
    const removed = [...had].some((part) => !has.has(part));
    if (removed || withoutParts(was) !== withoutParts(flow)) texts.push(`Changed the Flow “${flow.name}”`);
    if (added > 0) texts.push(linked(added, flow.name));
  }
  for (const [id, flow] of Object.entries(before.flows))
    if (flow && !after.flows[id]) texts.push(`Removed the Flow “${flow.name}”`);
  const toWriteBefore = flowsToWrite(before);
  for (const [id, name] of flowsToWrite(after))
    if (!toWriteBefore.has(id) && !before.flows[id]) texts.push(`Added the Flow to write “${name}”`);
  return texts.map((text) => ({ text, source: "file", at }));
}

// How long ago `at` was, at `now`, both in ms: "now", "12s ago", "3 min ago", "2 h ago".
export function since(at: number, now: number): string {
  const seconds = Math.round((now - at) / 1000);
  if (seconds < 5) return "now";
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  return `${Math.round(seconds / 3600)} h ago`;
}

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
